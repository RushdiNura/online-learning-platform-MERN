const mongoose = require('mongoose');
const Quiz = require('../models/Quiz');
const Course = require('../models/Course');
const Progress = require('../models/Progress');
const { asyncHandler } = require('../middleware/errorHandler');
const { isAdmin, isOwnerOrAdmin, getActiveEnrollment } = require('../utils/access');

const isString = (v) => typeof v === 'string';

// Validates (and normalises) a quiz payload from an instructor. Returns { error } with a
// message that says exactly what to fix, or { data } containing only whitelisted, trimmed fields.
// With { partial: true } (used for edits) every field is optional but still checked if present.
const validateQuizInput = (body, { partial = false } = {}) => {
  const data = {};

  if (!partial || body.title !== undefined) {
    if (!isString(body.title) || !body.title.trim()) return { error: 'Quiz title is required.' };
    if (body.title.trim().length > 150) return { error: 'Quiz title must be 150 characters or fewer.' };
    data.title = body.title.trim();
  }

  if (!partial || body.questions !== undefined) {
    const qs = body.questions;
    if (!Array.isArray(qs) || qs.length < 1) return { error: 'Add at least one question.' };
    if (qs.length > 100) return { error: 'A quiz can have at most 100 questions.' };

    const questions = [];
    for (let i = 0; i < qs.length; i += 1) {
      const q = qs[i];
      const label = `Question ${i + 1}`;
      if (!q || typeof q !== 'object') return { error: `${label} is invalid.` };
      if (!isString(q.question) || !q.question.trim()) return { error: `${label}: enter the question text.` };
      if (q.question.trim().length > 500) return { error: `${label}: the question must be 500 characters or fewer.` };

      if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6) {
        return { error: `${label}: provide between 2 and 6 answer options.` };
      }
      if (q.options.some((o) => !isString(o) || !o.trim())) {
        return { error: `${label}: every answer option needs text.` };
      }
      if (q.options.some((o) => o.trim().length > 300)) {
        return { error: `${label}: answer options must be 300 characters or fewer.` };
      }

      if (!Number.isInteger(q.correctAnswer) || q.correctAnswer < 0 || q.correctAnswer >= q.options.length) {
        return { error: `${label}: choose which option is correct.` };
      }

      const marks = q.marks === undefined ? 1 : q.marks;
      if (!Number.isInteger(marks) || marks < 1 || marks > 100) {
        return { error: `${label}: marks must be a whole number from 1 to 100.` };
      }

      const explanation = q.explanation === undefined || q.explanation === null ? '' : q.explanation;
      if (!isString(explanation) || explanation.length > 1000) {
        return { error: `${label}: the explanation must be text of 1000 characters or fewer.` };
      }

      questions.push({
        question: q.question.trim(),
        options: q.options.map((o) => o.trim()),
        correctAnswer: q.correctAnswer,
        explanation: explanation.trim(),
        marks,
      });
    }
    data.questions = questions;
  }

  if (body.passingScore !== undefined) {
    if (typeof body.passingScore !== 'number' || !(body.passingScore >= 0 && body.passingScore <= 100)) {
      return { error: 'Passing score must be a number from 0 to 100.' };
    }
    data.passingScore = body.passingScore;
  }

  if (body.timeLimit !== undefined) {
    if (!Number.isInteger(body.timeLimit) || body.timeLimit < 30 || body.timeLimit > 14400) {
      return { error: 'Time limit must be between 30 seconds and 4 hours.' };
    }
    data.timeLimit = body.timeLimit;
  }

  return { data };
};

// Loads a quiz and checks the caller may manage it (the course's instructor, or an admin).
// A quiz whose course no longer exists can only be managed by an admin.
const loadManageableQuiz = async (quizId, user) => {
  const quiz = await Quiz.findById(quizId);
  if (!quiz) return { status: 404, message: 'Quiz not found' };
  const course = await Course.findById(quiz.courseId);
  const allowed = course ? isOwnerOrAdmin(course, user) : isAdmin(user);
  if (!allowed) return { status: 403, message: 'Not authorized to manage this quiz' };
  return { quiz };
};

// @route GET /api/quizzes/course/:courseId
// Only enrolled students (and the course's instructor / admins) can see a course's quizzes.
exports.getCourseQuizzes = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.courseId);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

  const allowed =
    isOwnerOrAdmin(course, req.user) || Boolean(await getActiveEnrollment(req.user._id, course._id));
  if (!allowed) {
    return res.status(403).json({ success: false, message: 'Enroll in this course to access its quizzes' });
  }

  // Correct answers and explanations are only revealed in a submit result.
  const quizzes = await Quiz.find({ courseId: req.params.courseId });
  const sanitized = quizzes.map((q) => {
    const obj = q.toObject();
    obj.questions = obj.questions.map(({ correctAnswer, explanation, ...rest }) => rest);
    delete obj.attempts;
    return obj;
  });
  res.status(200).json({ success: true, count: sanitized.length, quizzes: sanitized });
});

// @route GET /api/quizzes/course/:courseId/manage   (the course's instructor or an admin)
// Same as the student listing but WITH correct answers and explanations, so they can be edited.
exports.getManageQuizzes = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.courseId);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
  if (!isOwnerOrAdmin(course, req.user)) {
    return res.status(403).json({ success: false, message: 'Not authorized to manage this course\'s quizzes' });
  }

  const quizzes = await Quiz.find({ courseId: req.params.courseId });
  const result = quizzes.map((q) => {
    const obj = q.toObject();
    obj.attemptCount = (obj.attempts || []).length;
    delete obj.attempts; // other students' answers are not needed to edit a quiz
    return obj;
  });
  res.status(200).json({ success: true, count: result.length, quizzes: result });
});

// @route POST /api/quizzes (instructor)
exports.createQuiz = asyncHandler(async (req, res) => {
  const { courseId } = req.body;
  if (!mongoose.isValidObjectId(courseId)) {
    return res.status(400).json({ success: false, message: 'A valid courseId is required' });
  }
  const course = await Course.findById(courseId);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
  if (!isOwnerOrAdmin(course, req.user)) {
    return res.status(403).json({ success: false, message: 'Not authorized to add a quiz to this course' });
  }

  const { error, data } = validateQuizInput(req.body);
  if (error) return res.status(400).json({ success: false, message: error });

  // Only validated, whitelisted fields — a client can't pre-seed `attempts` or other server-owned fields.
  const quiz = await Quiz.create({ ...data, courseId });
  res.status(201).json({ success: true, quiz });
});

// @route PUT /api/quizzes/:id   (the course's instructor or an admin)
// Editing keeps existing attempts; they were scored against the old version of the quiz.
exports.updateQuiz = asyncHandler(async (req, res) => {
  const loaded = await loadManageableQuiz(req.params.id, req.user);
  if (loaded.message) return res.status(loaded.status).json({ success: false, message: loaded.message });

  const { error, data } = validateQuizInput(req.body, { partial: true });
  if (error) return res.status(400).json({ success: false, message: error });

  loaded.quiz.set(data);
  await loaded.quiz.save();

  // Same shape as the manage listing: no per-student attempts, just a count.
  const quiz = loaded.quiz.toObject();
  quiz.attemptCount = (quiz.attempts || []).length;
  delete quiz.attempts;
  res.status(200).json({ success: true, quiz });
});

// @route DELETE /api/quizzes/:id   (the course's instructor or an admin)
exports.deleteQuiz = asyncHandler(async (req, res) => {
  const loaded = await loadManageableQuiz(req.params.id, req.user);
  if (loaded.message) return res.status(loaded.status).json({ success: false, message: loaded.message });

  // Remove this quiz's recorded scores from every student's course progress.
  await Progress.updateMany(
    { 'quizScores.quizId': loaded.quiz._id },
    { $pull: { quizScores: { quizId: loaded.quiz._id } } }
  );
  await loaded.quiz.deleteOne();
  res.status(200).json({ success: true, message: 'Quiz deleted' });
});

// @route POST /api/quizzes/:id/submit
exports.submitQuiz = asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.params.id);
  if (!quiz) return res.status(404).json({ success: false, message: 'Quiz not found' });

  if (!(await getActiveEnrollment(req.user._id, quiz.courseId))) {
    return res.status(403).json({ success: false, message: 'Enroll in this course to take its quizzes' });
  }

  // `answers` must be an array of selected option indices, one per question (-1 = unanswered).
  if (!Array.isArray(req.body.answers) || req.body.answers.length > quiz.questions.length) {
    return res.status(400).json({ success: false, message: 'answers must be an array with one entry per question' });
  }
  const answers = req.body.answers.map((a) => (Number.isInteger(a) ? a : -1));

  let earnedMarks = 0;
  let totalMarks = 0;
  const review = quiz.questions.map((q, i) => {
    totalMarks += q.marks;
    const correct = answers[i] === q.correctAnswer;
    if (correct) earnedMarks += q.marks;
    return {
      question: q.question,
      options: q.options,
      correctAnswer: q.correctAnswer,
      yourAnswer: answers[i],
      correct,
      explanation: q.explanation,
    };
  });

  const score = totalMarks > 0 ? Math.round((earnedMarks / totalMarks) * 100) : 0;
  const passed = score >= quiz.passingScore;

  quiz.attempts.push({ userId: req.user._id, answers, score, passed });
  await quiz.save();

  // Record quiz score against course progress
  let progress = await Progress.findOne({ userId: req.user._id, courseId: quiz.courseId });
  if (!progress) {
    progress = await Progress.create({ userId: req.user._id, courseId: quiz.courseId });
  }
  const existingIdx = progress.quizScores.findIndex((qs) => qs.quizId.toString() === quiz._id.toString());
  if (existingIdx > -1) {
    progress.quizScores[existingIdx] = { quizId: quiz._id, score, passed };
  } else {
    progress.quizScores.push({ quizId: quiz._id, score, passed });
  }
  await progress.save();

  res.status(200).json({ success: true, score, passed, passingScore: quiz.passingScore, review });
});

// @route GET /api/quizzes/:id/results
exports.getQuizResults = asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.params.id);
  if (!quiz) return res.status(404).json({ success: false, message: 'Quiz not found' });

  const myAttempts = quiz.attempts.filter((a) => a.userId.toString() === req.user._id.toString());
  res.status(200).json({ success: true, attempts: myAttempts });
});
