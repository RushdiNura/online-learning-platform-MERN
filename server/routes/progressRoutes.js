const express = require('express');
const router = express.Router();
const progress = require('../controllers/progressController');
const { protect, selfOrAdmin } = require('../middleware/auth');

router.post('/complete-lecture', protect, progress.completeLecture);
// :userId must be the caller's own id (or the caller must be an admin)
router.get('/:userId/:courseId', protect, selfOrAdmin('userId'), progress.getProgress);
router.put('/:userId/:courseId', protect, selfOrAdmin('userId'), progress.updateProgress);
router.get('/:userId', protect, selfOrAdmin('userId'), progress.getAllProgressForUser);

module.exports = router;
