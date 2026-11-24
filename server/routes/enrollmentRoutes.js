const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const enrollment = require('../controllers/enrollmentController');
const { protect, authorize, selfOrAdmin } = require('../middleware/auth');
const validate = require('../middleware/validate');

router.post(
  '/',
  protect,
  [body('courseId').isMongoId().withMessage('A valid courseId is required')],
  validate,
  enrollment.enrollInCourse
);
router.get('/user/:userId', protect, selfOrAdmin('userId'), enrollment.getUserEnrollments);
router.get('/course/:courseId', protect, authorize('instructor', 'admin'), enrollment.getCourseEnrollments);
// Progress is derived from completed lectures; setting it directly is an admin override.
router.put('/:id/progress', protect, authorize('admin'), enrollment.updateEnrollmentProgress);
router.delete('/:id', protect, enrollment.unenroll);

module.exports = router;
