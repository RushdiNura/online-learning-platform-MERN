const crypto = require('crypto');
const multer = require('multer');
const cloudinary = require('../config/cloudinary');

// A small multer storage engine that streams each upload straight to Cloudinary (nothing is
// written to disk). It replaces the unmaintained `multer-storage-cloudinary` wrapper, which
// is tied to the vulnerable Cloudinary SDK 1.x.
//
// Only server-chosen values are ever sent to Cloudinary: the folder and resource type are
// fixed per uploader and the public_id is random, never derived from the client's filename.
// (The Cloudinary SDK advisory GHSA-g4mf-96x5-5m2c is about user-controlled parameters.)
//
// After a successful upload multer sets req.file.path (the hosted https URL) and
// req.file.filename (the Cloudinary public_id), which is what uploadController reads.
class CloudinaryStorage {
  constructor({ folder, resourceType }) {
    this.folder = `lms/${folder}`;
    this.resourceType = resourceType;
  }

  _handleFile(req, file, cb) {
    let finished = false;
    const done = (err, info) => {
      if (finished) return;
      finished = true;
      cb(err, info);
    };

    const upload = cloudinary.uploader.upload_stream(
      { folder: this.folder, resource_type: this.resourceType, public_id: crypto.randomUUID() },
      (err, result) => {
        if (err) return done(err);
        return done(null, { path: result.secure_url, filename: result.public_id, size: result.bytes });
      }
    );

    // Multer waits for every in-flight _handleFile callback before it finishes a request, so
    // whenever we abandon the Cloudinary stream we MUST also call back. Otherwise the request hangs.
    const abandon = (err) => {
      upload.destroy();
      done(err);
    };
    file.stream.on('error', abandon); // the incoming file errored
    file.stream.on('limit', () => abandon(new Error('File too large'))); // over the size limit (multer sends the 400)
    file.stream.on('close', () => {
      // closed without being fully read: the client disconnected mid-upload
      if (!file.stream.readableEnded) abandon(new Error('Upload interrupted'));
    });

    file.stream.pipe(upload);
  }

  _removeFile(req, file, cb) {
    if (!file.filename) return cb(null); // the upload never completed, so there is nothing to delete
    return cloudinary.uploader.destroy(file.filename, { resource_type: this.resourceType }, () => cb(null));
  }
}

const reject = (message) => {
  const err = new Error(message);
  err.statusCode = 400; // surfaced to the client as a normal 400 by the error handler
  return err;
};

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Same list the frontend's ImageUpload allows. (SVG is deliberately excluded: it can carry scripts.)
const imageFileFilter = (req, file, cb) => {
  if (IMAGE_TYPES.includes(file.mimetype)) cb(null, true);
  else cb(reject('Only JPG, PNG or WEBP images are allowed'), false);
};

const videoFileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('video/')) cb(null, true);
  else cb(reject('Only video files are allowed'), false);
};

exports.uploadAvatar = multer({
  storage: new CloudinaryStorage({ folder: 'avatars', resourceType: 'image' }),
  fileFilter: imageFileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
});

exports.uploadThumbnail = multer({
  storage: new CloudinaryStorage({ folder: 'thumbnails', resourceType: 'image' }),
  fileFilter: imageFileFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
});

// uploadVideo / uploadResource are not wired to a route yet. Cloudinary's plain upload_stream
// accepts files up to 100MB, so the video limit matches that (it was 500MB, which could never work).
exports.uploadVideo = multer({
  storage: new CloudinaryStorage({ folder: 'videos', resourceType: 'video' }),
  fileFilter: videoFileFilter,
  limits: { fileSize: 100 * 1024 * 1024 },
});

exports.uploadResource = multer({
  storage: new CloudinaryStorage({ folder: 'resources', resourceType: 'raw' }),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
});
