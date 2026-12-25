const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Review = require('../models/Review');
const { asyncHandler } = require('../middleware/errorHandler');

// @route GET /api/admin/stats
exports.getPlatformStats = asyncHandler(async (req, res) => {
  const [
    totalUsers,
    totalStudents,
    totalInstructors,
    totalCourses,
    publishedCourses,
    draftCourses,
    totalEnrollments,
    totalReviews,
    courses,
    recentUsers,
    recentEnrollments,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ role: 'student' }),
    User.countDocuments({ role: 'instructor' }),
    Course.countDocuments(),
    Course.countDocuments({ status: 'published' }),
    Course.countDocuments({ status: 'draft' }),
    Enrollment.countDocuments(),
    Review.countDocuments(),
    Course.find().select('price studentsCount rating category'),
    User.find().sort('-createdAt').limit(5).select('name email role createdAt avatar'),
    Enrollment.find().sort('-createdAt').limit(5).populate('userId', 'name').populate('courseId', 'title'),
  ]);

  const totalRevenue = courses.reduce((sum, c) => sum + c.price * c.studentsCount, 0);
  const ratedCourses = courses.filter((c) => c.rating?.count > 0);
  const platformAvgRating = ratedCourses.length
    ? Math.round((ratedCourses.reduce((s, c) => s + c.rating.average, 0) / ratedCourses.length) * 10) / 10
    : 0;

  const categoryBreakdown = courses.reduce((acc, c) => {
    acc[c.category] = (acc[c.category] || 0) + 1;
    return acc;
  }, {});

  res.status(200).json({
    success: true,
    stats: {
      totalUsers,
      totalStudents,
      totalInstructors,
      totalCourses,
      publishedCourses,
      draftCourses,
      totalEnrollments,
      totalReviews,
      totalRevenue,
      platformAvgRating,
      categoryBreakdown,
    },
    recentUsers,
    recentEnrollments,
  });
});
