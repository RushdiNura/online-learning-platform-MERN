const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const review = require('../controllers/reviewController');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');

const ratingRule = (optional) => {
  const rule = body('rating');
  return (optional ? rule.optional() : rule)
    .isInt({ min: 1, max: 5 })
    .withMessage('Rating must be a whole number from 1 to 5')
    .toInt();
};
const commentRule = body('comment')
  .optional()
  .isString()
  .withMessage('Comment must be text')
  .trim()
  .isLength({ max: 1000 })
  .withMessage('Comment must be 1000 characters or fewer');

router.post(
  '/',
  protect,
  [body('courseId').isMongoId().withMessage('A valid courseId is required'), ratingRule(false), commentRule],
  validate,
  review.addReview
);
router.get('/course/:courseId', review.getCourseReviews);
router.put('/:id', protect, [ratingRule(true), commentRule], validate, review.updateReview);
router.delete('/:id', protect, review.deleteReview);

module.exports = router;
