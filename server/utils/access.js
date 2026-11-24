const Enrollment = require('../models/Enrollment');

// Small helpers shared by controllers so every access rule lives in one place.

const idOf = (v) => (v && v._id ? String(v._id) : v ? String(v) : '');

const isAdmin = (user) => Boolean(user) && user.role === 'admin';

// True if `user` is the course's instructor or an admin. Works whether `course.instructor`
// is a bare ObjectId or a populated user document.
const isOwnerOrAdmin = (course, user) =>
  Boolean(user) && (isAdmin(user) || (idOf(course.instructor) !== '' && idOf(course.instructor) === String(user._id)));

// The enrollment (if any) that entitles `userId` to a course's content.
const getActiveEnrollment = (userId, courseId) =>
  Enrollment.findOne({ userId, courseId, status: { $ne: 'cancelled' } });

// Copy only the listed keys (and only keys that were actually sent) from an object.
// Used to whitelist request bodies so clients can't set fields like `rating`,
// `studentsCount` or `instructor`.
const pick = (obj, keys) => {
  const out = {};
  if (!obj || typeof obj !== 'object') return out;
  keys.forEach((k) => {
    if (Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined) out[k] = obj[k];
  });
  return out;
};

// Only accept plain, non-empty strings from query-strings (blocks `?category[$ne]=x`).
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

const num = (v) => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const clampInt = (v, fallback, min, max) => {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
};

const countLectures = (sections) =>
  (Array.isArray(sections) ? sections : []).reduce(
    (sum, s) => sum + (s && Array.isArray(s.lectures) ? s.lectures.length : 0),
    0
  );

module.exports = { idOf, isAdmin, isOwnerOrAdmin, getActiveEnrollment, pick, str, num, clampInt, countLectures };
