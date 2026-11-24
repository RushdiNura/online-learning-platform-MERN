const mongoose = require('mongoose');
const Progress = require('../models/Progress');
const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const Certificate = require('../models/Certificate');
const User = require('../models/User');
const { asyncHandler } = require('../middleware/errorHandler');
const { sendCertificateEmail } = require('../utils/emailService');
const { getActiveEnrollment } = require('../utils/access');

const lectureIdsOf = (course) =>
  new Set((course.sections || []).flatMap((s) => (s.lectures || []).map((l) => String(l._id))));

const recalcAndIssueCertificateIfDone = async (progressDoc, course) => {
  // Computed from the course's *current* lectures, so lectures that were deleted later
  // (or ids that never belonged to the course) can't inflate progress.
  const lectureIds = lectureIdsOf(course);
  const totalLectures = lectureIds.size;
  const completedCount = progressDoc.completedLectures.filter((id) => lectureIds.has(String(id))).length;
  const pct = totalLectures > 0 ? Math.round((completedCount / totalLectures) * 100) : 0;

  progressDoc.overallProgress = Math.min(pct, 100);
  progressDoc.completed = pct >= 100;
  progressDoc.lastAccessed = new Date();

  await progressDoc.save();

  await Enrollment.findOneAndUpdate(
    { userId: progressDoc.userId, courseId: progressDoc.courseId },
    { progress: progressDoc.overallProgress, ...(progressDoc.completed ? { status: 'completed', completedAt: new Date() } : {}) }
  );
  await User.findOneAndUpdate(
    { _id: progressDoc.userId, 'enrolledCourses.courseId': progressDoc.courseId },
    { $set: { 'enrolledCourses.$.progress': progressDoc.overallProgress } }
  );

  if (progressDoc.completed && !progressDoc.certificateIssued) {
    // Atomically claim the right to issue the certificate, so two simultaneous
    // "complete" requests can't create two certificates.
    const claimed = await Progress.findOneAndUpdate(
      { _id: progressDoc._id, certificateIssued: { $ne: true } },
      { certificateIssued: true }
    );
    if (claimed) {
      try {
        const user = await User.findById(progressDoc.userId);
        const cert = await Certificate.create({
          userId: progressDoc.userId,
          courseId: progressDoc.courseId,
          courseTitle: course.title,
        });
        progressDoc.certificateIssued = true;
        await User.findByIdAndUpdate(progressDoc.userId, { $push: { certificates: cert._id } });
        if (user) sendCertificateEmail(user, course, cert.verificationCode);
      } catch (err) {
        await Progress.updateOne({ _id: progressDoc._id }, { certificateIssued: false });
        throw err;
      }
    }
  }

  return progressDoc;
};

// @route GET /api/progress/:userId/:courseId   (self or admin — enforced in the route)
exports.getProgress = asyncHandler(async (req, res) => {
  const progress = await Progress.findOne({ userId: req.params.userId, courseId: req.params.courseId });
  if (!progress) return res.status(404).json({ success: false, message: 'Progress record not found' });
  res.status(200).json({ success: true, progress });
});

// @route GET /api/progress/:userId   (self or admin — enforced in the route)
exports.getAllProgressForUser = asyncHandler(async (req, res) => {
  const progress = await Progress.find({ userId: req.params.userId }).populate('courseId', 'title thumbnail');
  const visible = progress.filter((p) => p.courseId);
  res.status(200).json({ success: true, count: visible.length, progress: visible });
});

// @route PUT /api/progress/:userId/:courseId   (self or admin — enforced in the route)
// Records where the learner is (lastLectureId). Completion is only ever changed through
// POST /progress/complete-lecture.
exports.updateProgress = asyncHandler(async (req, res) => {
  const { userId, courseId } = req.params;
  const course = await Course.findById(courseId);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

  if (!(await getActiveEnrollment(userId, courseId))) {
    return res.status(403).json({ success: false, message: 'Not enrolled in this course' });
  }

  const { lastLectureId } = req.body;
  if (lastLectureId !== undefined && !lectureIdsOf(course).has(String(lastLectureId))) {
    return res.status(400).json({ success: false, message: 'Lecture does not belong to this course' });
  }

  let progress = await Progress.findOne({ userId, courseId });
  if (!progress) progress = await Progress.create({ userId, courseId });

  if (lastLectureId !== undefined) progress.lastLectureId = lastLectureId;
  await recalcAndIssueCertificateIfDone(progress, course);

  res.status(200).json({ success: true, progress });
});

// @route POST /api/progress/complete-lecture
exports.completeLecture = asyncHandler(async (req, res) => {
  const { courseId, lectureId } = req.body;
  if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(lectureId)) {
    return res.status(400).json({ success: false, message: 'courseId and lectureId are required' });
  }

  const course = await Course.findById(courseId);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

  // Progress (and therefore certificates) can only be earned by enrolled students,
  // for lectures that actually belong to the course.
  if (!(await getActiveEnrollment(req.user._id, courseId))) {
    return res.status(403).json({ success: false, message: 'Enroll in this course to track your progress' });
  }
  if (!lectureIdsOf(course).has(String(lectureId))) {
    return res.status(400).json({ success: false, message: 'That lecture does not belong to this course' });
  }

  let progress = await Progress.findOne({ userId: req.user._id, courseId });
  if (!progress) {
    progress = await Progress.create({ userId: req.user._id, courseId });
  }

  if (!progress.completedLectures.some((id) => String(id) === String(lectureId))) {
    progress.completedLectures.push(lectureId);
  }
  progress.lastLectureId = lectureId;

  await recalcAndIssueCertificateIfDone(progress, course);

  res.status(200).json({ success: true, progress });
});
