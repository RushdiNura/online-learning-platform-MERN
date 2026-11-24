const jwt = require('jsonwebtoken');

// `tv` is the user's token version. Bumping user.tokenVersion (password change/reset, or
// "log out of all devices") makes every token issued before the bump fail verification,
// which is what makes server-side revocation possible with otherwise stateless JWTs.
// `typ: 'refresh'` marks refresh tokens so they can never be used as access tokens.
exports.generateAccessToken = (userId, tokenVersion = 0) =>
  jwt.sign({ id: userId, tv: tokenVersion }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || '7d',
  });

exports.generateRefreshToken = (userId, tokenVersion = 0) =>
  jwt.sign({ id: userId, tv: tokenVersion, typ: 'refresh' }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRE || '30d',
  });
