const User = require('../models/User');
const Course = require('../models/Course');
const { asyncHandler } = require('../middleware/errorHandler');

const PRIVATE_FIELDS = '-password -resetPasswordToken -resetPasswordExpire -tokenVersion';

// @route GET /api/users/:id
// A user (or an admin) sees the full profile; everyone else only sees public fields.
// (Previously `select('-password')` also leaked resetPasswordToken/Expire to any logged-in user.)
exports.getUser = asyncHandler(async (req, res) => {
  const isSelfOrAdmin = String(req.user._id) === String(req.params.id) || req.user.role === 'admin';
  const user = await User.findById(req.params.id).select(
    isSelfOrAdmin ? PRIVATE_FIELDS : 'name avatar bio headline role'
  );
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  res.status(200).json({ success: true, user });
});

// @route GET /api/users (admin)
exports.getUsers = asyncHandler(async (req, res) => {
  const role = ['student', 'instructor', 'admin'].includes(req.query.role) ? req.query.role : undefined;
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
  const query = role ? { role } : {};
  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    User.find(query).select(PRIVATE_FIELDS).skip(skip).limit(limit).sort('-createdAt'),
    User.countDocuments(query),
  ]);

  res.status(200).json({ success: true, count: users.length, total, users });
});

// @route POST /api/users/wishlist/:courseId
exports.toggleWishlist = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  const courseId = req.params.courseId;

  const course = await Course.findById(courseId);
  if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

  const idx = user.wishlist.findIndex((id) => id.toString() === courseId);
  let inWishlist;
  if (idx > -1) {
    user.wishlist.splice(idx, 1);
    inWishlist = false;
  } else {
    user.wishlist.push(courseId);
    inWishlist = true;
  }
  await user.save();

  res.status(200).json({ success: true, inWishlist, wishlist: user.wishlist });
});

// @route GET /api/users/wishlist
exports.getWishlist = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate('wishlist');
  res.status(200).json({ success: true, wishlist: user.wishlist });
});

// @route PUT /api/users/:id/deactivate (admin)
exports.deactivateUser = asyncHandler(async (req, res) => {
  if (req.params.id === req.user._id.toString()) {
    return res.status(400).json({ success: false, message: 'You cannot deactivate your own account' });
  }
  const user = await User.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  res.status(200).json({ success: true, message: 'User deactivated' });
});

// @route PUT /api/users/:id/activate (admin)
exports.activateUser = asyncHandler(async (req, res) => {
  const user = await User.findByIdAndUpdate(req.params.id, { isActive: true }, { new: true });
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  res.status(200).json({ success: true, message: 'User reactivated' });
});
