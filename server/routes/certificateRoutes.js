const express = require('express');
const router = express.Router();
const certificate = require('../controllers/certificateController');
const { protect, selfOrAdmin } = require('../middleware/auth');

router.get('/verify/:code', certificate.verifyCertificate);
router.get('/user/:userId', protect, selfOrAdmin('userId'), certificate.getUserCertificates);

module.exports = router;
