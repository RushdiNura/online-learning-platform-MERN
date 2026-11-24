const mongoose = require('mongoose');
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const Course = require('../models/Course');
const User = require('../models/User');
const { asyncHandler } = require('../middleware/errorHandler');
const { sendEnrollmentEmail } = require('../utils/emailService');
const { isOwnerOrAdmin } = require('../utils/access');

// @route POST /api/enrollments
exports.enrollInCourse = asyncHandler(async (req, res) => {
  const { courseId } = req.body;
  if (!mongoose.isValidObjectId(courseId)) {
    return res.status(400).json({ success: false, message: 'A valid courseId is required' });
  }

  const course = await Course.findById(courseId);
  // Unpublished courses are invisible to students, so they can't be enrolled in either.
  if (!course || course.status !== 'published') {
    return res.status(404).json({ success: false, message: 'Course not found' });
  }

  if (String(course.instructor) === String(req.user._id)) {
    return res.status(400).json({ success: false, message: 'You cannot enroll in your own course' });
  }

  // There is no payment provider integrated, so a paid course can never be *paid for*.
  // Previously this route recorded paid courses as "paid" without charging anyone.
  // Now paid courses are refused unless ALLOW_DEMO_ENROLLMENT=true (for demos/portfolios),
  // in which case the enrollment is recorded as payment "pending" with amountPaid 0.
  let paymentStatus = 'free';
  if (course.price > 0) {
    if (process.env.ALLOW_DEMO_ENROLLMENT !== 'true') {
      return res.status(402).json({
        success: false,
        message: 'Payments are not enabled yet, so this paid course cannot be purchased.',
      });
    }
    paymentStatus = 'pending';
  }

  const existing = await Enrollment.findOne({ userId: req.user._id, courseId });
  if (existing) {
    return res.status(400).json({ success: false, message: 'Already enrolled in this course' });
  }

  let enrollment;
  try {
    enrollment = await Enrollment.create({ userId: req.user._id, courseId, paymentStatus, amountPaid: 0 });
  } catch (err) {
    // The unique (userId, courseId) index catches double-clicks / concurrent requests.
    if (err && err.code === 11000) {
      return res.status(400).json({ success: false, message: 'Already enrolled in this course' });
    }
    throw err;
  }

  await Progress.findOneAndUpdate(
    { userId: req.user._id, courseId },
    { $setOnInsert: { userId: req.user._id, courseId } },
    { upsert: true }
  );
  await Course.findByIdAndUpdate(courseId, { $inc: { studentsCount: 1 } });
  await User.findByIdAndUpdate(req.user._id, {
    $push: { enrolledCourses: { courseId, enrolledAt: new Date(), progress: 0 } },
  });

  sendEnrollmentEmail(req.user, course);

  res.status(201).json({ success: true, enrollment });
});

// @route GET /api/enrollments/user/:userId   (self or admin — enforced in the route)
exports.getUserEnrollments = asyncHandler(async (req, res) => {
  const enrollments = await Enrollment.find({ userId: req.params.userId })
    .populate({ path: 'courseId', select: 'title thumbnail instructor totalDuration totalLectures rating' })
    .sort('-createdAt');

  // Skip enrollments whose course no longer exists (e.g. deleted before cascade delete existed).
  const visible = enrollments.filter((e) => e.courseId);
  res.status(200).json({ success: true, count: visible.length, enrollments: visible });
});

// @route GET /api/enrollments/course/:courseId (instructor)
exports.getCourseEnrollments = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.courseId);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
  if (!isOwnerOrAdmin(course, req.user)) {
    return res.status(403).json({ success: false, message: 'Not authorized to view these enrollments' });
  }

  const enrollments = await Enrollment.find({ courseId: req.params.courseId })
    .populate('userId', 'name email avatar')
    .sort('-createdAt');

  res.status(200).json({ success: true, count: enrollments.length, enrollments });
});

// @route PUT /api/enrollments/:id/progress   (admin only — enforced in the route)
// Progress is normally derived from completed lectures by the progress controller; this is
// an administrative override and the value is clamped to 0-100.
exports.updateEnrollmentProgress = asyncHandler(async (req, res) => {
  const progress = Math.min(Math.max(Number(req.body.progress) || 0, 0), 100);
  const enrollment = await Enrollment.findById(req.params.id);
  if (!enrollment) return res.status(404).json({ success: false, message: 'Enrollment not found' });

  enrollment.progress = progress;
  if (progress >= 100) {
    enrollment.status = 'completed';
    enrollment.completedAt = new Date();
  }
  await enrollment.save();

  res.status(200).json({ success: true, enrollment });
});

// @route DELETE /api/enrollments/:id
exports.unenroll = asyncHandler(async (req, res) => {
  const enrollment = await Enrollment.findById(req.params.id);
  if (!enrollment) return res.status(404).json({ success: false, message: 'Enrollment not found' });

  if (String(enrollment.userId) !== String(req.user._id) && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized' });
  }

  await enrollment.deleteOne();
  await Progress.findOneAndDelete({ userId: enrollment.userId, courseId: enrollment.courseId });
  await User.findByIdAndUpdate(enrollment.userId, { $pull: { enrolledCourses: { courseId: enrollment.courseId } } });
  await Course.updateOne({ _id: enrollment.courseId, studentsCount: { $gt: 0 } }, { $inc: { studentsCount: -1 } });

  res.status(200).json({ success: true, message: 'Unenrolled successfully' });
});
