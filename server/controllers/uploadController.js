const { asyncHandler } = require('../middleware/errorHandler');

// @route POST /api/uploads/thumbnail
// Requires the `uploadThumbnail` multer/Cloudinary middleware to run first (field name: "thumbnail").
exports.uploadThumbnail = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No image file was provided' });
  }
  // multer-storage-cloudinary attaches the hosted URL as req.file.path
  res.status(200).json({ success: true, url: req.file.path, publicId: req.file.filename });
});
