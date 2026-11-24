const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Verifies JWT and attaches req.user
exports.protect = async (req, res, next) => {
  try {
    let token;
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({ success: false, message: 'Not authorized, no token provided' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    // A refresh token must never work as an access token.
    if (decoded.typ === 'refresh') {
      return res.status(401).json({ success: false, message: 'Not authorized, token failed or expired' });
    }
    const user = await User.findById(decoded.id);

    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: 'Not authorized, user not found' });
    }
    // Tokens issued before a password change / "log out everywhere" carry an older version.
    // Tokens issued before this feature existed have no `tv` and count as version 0.
    if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
      return res.status(401).json({ success: false, message: 'Session expired, please sign in again' });
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Not authorized, token failed or expired' });
  }
};

// Like protect(), but never rejects the request — just attaches req.user when a
// valid token is present. Used by routes that are public but need to show more
// (e.g. draft courses) to the resource's owner or an admin.
exports.optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = decoded.typ === 'refresh' ? null : await User.findById(decoded.id);
      if (user && user.isActive && (decoded.tv ?? 0) === (user.tokenVersion ?? 0)) req.user = user;
    }
  } catch {
    // Invalid/expired token on a public route — proceed as anonymous rather than erroring.
  }
  next();
};

// Allows the request only if the :param user id in the URL is the caller's own id
// (or the caller is an admin). Fixes routes like GET /progress/:userId/... where any
// logged-in user could otherwise read or change another user's records by editing the URL.
// Must run after protect().
exports.selfOrAdmin = (param = 'userId') => (req, res, next) => {
  if (req.user && (req.user.role === 'admin' || String(req.user._id) === String(req.params[param]))) {
    return next();
  }
  return res.status(403).json({ success: false, message: 'You can only access your own data' });
};

// Restrict access to specific roles: authorize('instructor', 'admin')
exports.authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Role '${req.user ? req.user.role : 'guest'}' is not authorized to access this route`,
      });
    }
    next();
  };
};
