const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const Review = require('../models/Review');
const Quiz = require('../models/Quiz');
const User = require('../models/User');
const { asyncHandler } = require('../middleware/errorHandler');
const { isAdmin, isOwnerOrAdmin, getActiveEnrollment, pick, str, num, clampInt, countLectures } = require('../utils/access');

// Fields an instructor may set. Everything else (rating, studentsCount, instructor,
// reviews, slug, totals...) is server-controlled and ignored if a client sends it.
const COURSE_FIELDS = [
  'title', 'description', 'shortDescription', 'category', 'subcategory', 'level', 'language',
  'price', 'originalPrice', 'thumbnail', 'previewVideo', 'whatYouWillLearn', 'requirements',
  'sections', 'tags', 'status',
];
const LECTURE_FIELDS = ['title', 'videoUrl', 'duration', 'resources', 'preview'];

const SORTS = ['-createdAt', 'createdAt', 'price', '-price', '-rating.average', '-studentsCount', 'title'];
const MAX_PAGE_SIZE = 50;

const NOT_PUBLISHABLE = 'Add at least one lecture before publishing this course.';

// @route GET /api/courses
exports.getCourses = asyncHandler(async (req, res) => {
  const query = {};

  // Only admins may list anything other than published courses.
  let statusFilter = 'published';
  if (isAdmin(req.user)) {
    const requested = str(req.query.status);
    if (requested === 'all') statusFilter = null;
    else if (requested === 'draft' || requested === 'published') statusFilter = requested;
  }
  if (statusFilter) query.status = statusFilter;

  const category = str(req.query.category);
  const level = str(req.query.level);
  const search = str(req.query.search);
  const rating = num(req.query.rating);
  const minPrice = num(req.query.minPrice);
  const maxPrice = num(req.query.maxPrice);

  if (category) query.category = category;
  if (level) query.level = level;
  if (rating !== undefined) query['rating.average'] = { $gte: rating };
  if (minPrice !== undefined || maxPrice !== undefined) {
    query.price = {};
    if (minPrice !== undefined) query.price.$gte = minPrice;
    if (maxPrice !== undefined) query.price.$lte = maxPrice;
  }
  if (search) query.$text = { $search: search };

  const sort = SORTS.includes(req.query.sort) ? req.query.sort : '-createdAt';
  const page = clampInt(req.query.page, 1, 1, 1000000);
  const limit = clampInt(req.query.limit, 12, 1, MAX_PAGE_SIZE);
  const skip = (page - 1) * limit;

  const [courses, total] = await Promise.all([
    Course.find(query)
      .populate('instructor', 'name avatar headline')
      .select('-sections')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Course.countDocuments(query),
  ]);

  res.status(200).json({
    success: true,
    count: courses.length,
    total,
    page,
    pages: Math.ceil(total / limit),
    courses,
  });
});

// @route GET /api/courses/:id   (public, but content is gated)
// Everyone can see a published course's outline. Video URLs and resources are only
// returned for preview lectures unless the caller is enrolled, the course's instructor,
// or an admin. Drafts are only visible to their instructor/admin.
exports.getCourse = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id)
    .populate('instructor', 'name avatar bio headline')
    .populate({ path: 'reviews', populate: { path: 'userId', select: 'name avatar' } });

  if (!course) {
    return res.status(404).json({ success: false, message: 'Course not found' });
  }

  const ownerOrAdmin = isOwnerOrAdmin(course, req.user);

  if (course.status !== 'published' && !ownerOrAdmin) {
    return res.status(404).json({ success: false, message: 'Course not found' });
  }

  let hasFullAccess = ownerOrAdmin;
  if (!hasFullAccess && req.user) {
    hasFullAccess = Boolean(await getActiveEnrollment(req.user._id, course._id));
  }

  const data = course.toObject();
  if (!hasFullAccess) {
    data.sections = (data.sections || []).map((section) => ({
      ...section,
      lectures: (section.lectures || []).map((lecture) =>
        lecture.preview ? lecture : { ...lecture, videoUrl: '', resources: [] }
      ),
    }));
  }

  res.status(200).json({ success: true, course: data, hasFullAccess });
});

// @route POST /api/courses (instructor/admin)
exports.createCourse = asyncHandler(async (req, res) => {
  const data = pick(req.body, COURSE_FIELDS);

  if (data.status === 'published' && countLectures(data.sections) === 0) {
    return res.status(400).json({ success: false, message: NOT_PUBLISHABLE });
  }

  const course = await Course.create({ ...data, instructor: req.user._id });
  res.status(201).json({ success: true, course });
});

// @route PUT /api/courses/:id
// Loads the document and calls save() (instead of findByIdAndUpdate) so the model's
// pre-save hook runs and totalLectures / totalDuration stay correct after curriculum edits.
exports.updateCourse = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

  if (!isOwnerOrAdmin(course, req.user)) {
    return res.status(403).json({ success: false, message: 'Not authorized to edit this course' });
  }

  const updates = pick(req.body, COURSE_FIELDS);

  const nextStatus = updates.status ?? course.status;
  const nextSections = updates.sections ?? course.sections;
  if (nextStatus === 'published' && countLectures(nextSections) === 0) {
    return res.status(400).json({ success: false, message: NOT_PUBLISHABLE });
  }

  course.set(updates);
  await course.save();
  res.status(200).json({ success: true, course });
});

// @route DELETE /api/courses/:id
// Removes everything that only makes sense with the course. Issued certificates are kept
// (they carry a courseTitle snapshot) because they're a record the learner earned.
exports.deleteCourse = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

  if (!isOwnerOrAdmin(course, req.user)) {
    return res.status(403).json({ success: false, message: 'Not authorized to delete this course' });
  }

  const courseId = course._id;
  await Promise.all([
    Enrollment.deleteMany({ courseId }),
    Progress.deleteMany({ courseId }),
    Review.deleteMany({ courseId }),
    Quiz.deleteMany({ courseId }),
    User.updateMany(
      { $or: [{ wishlist: courseId }, { 'enrolledCourses.courseId': courseId }] },
      { $pull: { wishlist: courseId, enrolledCourses: { courseId } } }
    ),
  ]);
  await course.deleteOne();

  res.status(200).json({ success: true, message: 'Course deleted' });
});

// @route POST /api/courses/:id/lessons  (adds a section, or a lecture to a section via body.sectionId)
exports.addLesson = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
  if (!isOwnerOrAdmin(course, req.user)) {
    return res.status(403).json({ success: false, message: 'Not authorized to modify this course' });
  }

  const { sectionId, sectionTitle } = req.body;
  const lecture = pick(req.body.lecture, LECTURE_FIELDS);
  const hasLecture = Object.keys(lecture).length > 0;

  if (sectionId) {
    const section = course.sections.id(sectionId);
    if (!section) return res.status(404).json({ success: false, message: 'Section not found' });
    if (!hasLecture) return res.status(400).json({ success: false, message: 'Lecture details are required' });
    section.lectures.push(lecture);
  } else {
    course.sections.push({ title: sectionTitle, lectures: hasLecture ? [lecture] : [] });
  }

  await course.save();
  res.status(201).json({ success: true, course });
});

// @route PUT /api/courses/:id/lessons/:lessonId
exports.updateLesson = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
  if (!isOwnerOrAdmin(course, req.user)) {
    return res.status(403).json({ success: false, message: 'Not authorized to modify this course' });
  }

  const updates = pick(req.body, LECTURE_FIELDS);
  let updated = false;
  for (const section of course.sections) {
    const lecture = section.lectures.id(req.params.lessonId);
    if (lecture) {
      Object.assign(lecture, updates);
      updated = true;
      break;
    }
  }
  if (!updated) return res.status(404).json({ success: false, message: 'Lesson not found' });

  await course.save();
  res.status(200).json({ success: true, course });
});

// @route DELETE /api/courses/:id/lessons/:lessonId
exports.deleteLesson = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
  if (!isOwnerOrAdmin(course, req.user)) {
    return res.status(403).json({ success: false, message: 'Not authorized to modify this course' });
  }

  let removed = false;
  for (const section of course.sections) {
    const lecture = section.lectures.id(req.params.lessonId);
    if (lecture) {
      lecture.deleteOne();
      removed = true;
      break;
    }
  }
  if (!removed) return res.status(404).json({ success: false, message: 'Lesson not found' });

  await course.save();
  res.status(200).json({ success: true, course });
});

// @route GET /api/courses/instructor/:id
// Publicly lists an instructor's published courses; the instructor (or an admin) also
// sees their drafts. Sections are never included here — they contain video URLs.
exports.getInstructorCourses = asyncHandler(async (req, res) => {
  const isSelfOrAdmin = req.user && (String(req.user._id) === String(req.params.id) || isAdmin(req.user));
  const query = { instructor: req.params.id };
  if (!isSelfOrAdmin) query.status = 'published';

  const courses = await Course.find(query).select('-sections').sort('-createdAt');
  res.status(200).json({ success: true, count: courses.length, courses });
});
