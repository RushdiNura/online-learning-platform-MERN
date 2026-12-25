const express = require('express');
const router = express.Router();
const upload = require('../controllers/uploadController');
const { protect, authorize } = require('../middleware/auth');
const { uploadThumbnail } = require('../middleware/upload');

// Multer surfaces file-validation errors (bad type/too large) via next(err); the
// central errorHandler formats those into a normal JSON error response.
router.post(
  '/thumbnail',
  protect,
  authorize('instructor', 'admin'),
  (req, res, next) => uploadThumbnail.single('thumbnail')(req, res, next),
  upload.uploadThumbnail
);

module.exports = router;
