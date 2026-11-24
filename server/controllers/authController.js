const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { asyncHandler } = require('../middleware/errorHandler');
const { generateAccessToken, generateRefreshToken } = require('../utils/generateToken');
const { sendWelcomeEmail, sendPasswordResetEmail } = require('../utils/emailService');

const issueTokens = (user) => ({
  accessToken: generateAccessToken(user._id, user.tokenVersion || 0),
  refreshToken: generateRefreshToken(user._id, user.tokenVersion || 0),
});

const sendAuthResponse = (user, statusCode, res) => {
  res.status(statusCode).json({
    success: true,
    ...issueTokens(user),
    user: user.toSafeObject(),
  });
};

// @route POST /api/auth/register
exports.register = asyncHandler(async (req, res) => {
  const { name, email, password, role } = req.body;

  const existing = await User.findOne({ email });
  if (existing) {
    return res.status(400).json({ success: false, message: 'Email is already registered' });
  }

  const user = await User.create({
    name,
    email,
    password,
    role: ['student', 'instructor'].includes(role) ? role : 'student',
  });

  sendWelcomeEmail(user);
  sendAuthResponse(user, 201, res);
});

// @route POST /api/auth/login
exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    return res.status(401).json({ success: false, message: 'Invalid email or password' });
  }
  if (!user.isActive) {
    return res.status(403).json({ success: false, message: 'This account has been deactivated' });
  }

  sendAuthResponse(user, 200, res);
});

// @route POST /api/auth/logout
exports.logout = asyncHandler(async (req, res) => {
  // Tokens are stateless, so a normal logout is the client discarding them. Send
  // { "allDevices": true } to also invalidate every token this user holds (all devices).
  if (req.body && req.body.allDevices === true) {
    await User.findByIdAndUpdate(req.user._id, { $inc: { tokenVersion: 1 } });
  }
  res.status(200).json({ success: true, message: 'Logged out successfully' });
});

// @route POST /api/auth/refresh   body: { refreshToken }
// Exchanges a valid refresh token for a fresh access token (and a fresh refresh token, which
// extends the session while the user stays active).
exports.refresh = asyncHandler(async (req, res) => {
  const invalid = () => res.status(401).json({ success: false, message: 'Session expired, please sign in again' });

  // If both secrets were set to the same value, an access token would pass as a refresh token.
  if (!process.env.JWT_REFRESH_SECRET || process.env.JWT_REFRESH_SECRET === process.env.JWT_SECRET) {
    return res.status(503).json({ success: false, message: 'Token refresh is not configured on the server' });
  }

  let decoded;
  try {
    decoded = jwt.verify(req.body.refreshToken, process.env.JWT_REFRESH_SECRET);
  } catch {
    return invalid();
  }
  if (decoded.typ && decoded.typ !== 'refresh') return invalid();

  const user = await User.findById(decoded.id);
  if (!user || !user.isActive || (decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) return invalid();

  res.status(200).json({ success: true, ...issueTokens(user) });
});

// @route GET /api/auth/me
exports.getMe = asyncHandler(async (req, res) => {
  res.status(200).json({ success: true, user: req.user.toSafeObject() });
});

// @route PUT /api/auth/update-profile
exports.updateProfile = asyncHandler(async (req, res) => {
  const allowedFields = ['name', 'bio', 'headline', 'avatar'];
  const updates = {};
  allowedFields.forEach((field) => {
    if (req.body[field] !== undefined) updates[field] = req.body[field];
  });

  const user = await User.findByIdAndUpdate(req.user._id, updates, {
    new: true,
    runValidators: true,
  });

  res.status(200).json({ success: true, user: user.toSafeObject() });
});

// @route PUT /api/auth/change-password
exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select('+password');

  // 400, not 401: a 401 makes clients think the session expired and sign the user out.
  if (!(await user.comparePassword(currentPassword))) {
    return res.status(400).json({ success: false, message: 'Current password is incorrect' });
  }

  user.password = newPassword;
  user.tokenVersion = (user.tokenVersion || 0) + 1; // signs the account out everywhere else
  await user.save();

  // Fresh tokens so the device that changed the password stays signed in.
  res.status(200).json({ success: true, message: 'Password updated successfully', ...issueTokens(user) });
});

// @route POST /api/auth/forgot-password
exports.forgotPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (!user) {
    // Don't reveal whether the email exists
    return res.status(200).json({ success: true, message: 'If that email exists, a reset link has been sent' });
  }

  const resetToken = crypto.randomBytes(32).toString('hex');
  user.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
  user.resetPasswordExpire = Date.now() + 10 * 60 * 1000; // 10 minutes
  await user.save({ validateBeforeSave: false });

  const resetUrl = `${process.env.CLIENT_URL}/reset-password/${resetToken}`;
  // Deliberately not awaited: sending takes a while, and waiting would make this response slower
  // for registered emails than for unknown ones, which would reveal which addresses have accounts.
  // (sendEmail never rejects; it logs failures itself.)
  sendPasswordResetEmail(user, resetUrl);

  res.status(200).json({ success: true, message: 'If that email exists, a reset link has been sent' });
});

// @route PUT /api/auth/reset-password/:token
exports.resetPassword = asyncHandler(async (req, res) => {
  const hashedToken = crypto.createHash('sha256').update(req.params.token).digest('hex');

  const user = await User.findOne({
    resetPasswordToken: hashedToken,
    resetPasswordExpire: { $gt: Date.now() },
  });

  if (!user) {
    return res.status(400).json({ success: false, message: 'Invalid or expired reset token' });
  }

  user.password = req.body.password;
  user.tokenVersion = (user.tokenVersion || 0) + 1; // anyone holding an old token is signed out
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  await user.save();

  sendAuthResponse(user, 200, res);
});
