// Strips MongoDB operator keys ("$ne", "$gt", ...) and dotted keys from user input so
// they can never reach a query as operators (NoSQL injection). Runs on body, query and
// params. This is a dependency-free equivalent of express-mongo-sanitize.
const clean = (value) => {
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out = {};
    Object.keys(value).forEach((key) => {
      if (key.startsWith('$') || key.includes('.')) return;
      out[key] = clean(value[key]);
    });
    return out;
  }
  return value;
};

const sanitizeInput = (req, res, next) => {
  if (req.body) req.body = clean(req.body);
  if (req.query) req.query = clean(req.query);
  if (req.params) req.params = clean(req.params);
  next();
};

module.exports = { sanitizeInput, clean };
