jest.mock('../models/User', () => require('./helpers').modelMock());
jest.mock('../models/Course', () => require('./helpers').modelMock());
jest.mock('../models/Enrollment', () => require('./helpers').modelMock());
jest.mock('../models/Progress', () => require('./helpers').modelMock());
jest.mock('../models/Review', () => require('./helpers').modelMock());
jest.mock('../models/Quiz', () => require('./helpers').modelMock());
jest.mock('../models/Certificate', () => require('./helpers').modelMock());
jest.mock('../utils/emailService', () => ({
  sendWelcomeEmail: jest.fn(),
  sendEnrollmentEmail: jest.fn(),
  sendCertificateEmail: jest.fn(),
  sendPasswordResetEmail: jest.fn(),
  sendEmail: jest.fn(),
}));

const request = require('supertest');
const app = require('../server');
const { query, tokenFor, ID, user } = require('./helpers');

const User = require('../models/User');
const Course = require('../models/Course');
const Progress = require('../models/Progress');
const Quiz = require('../models/Quiz');

const loginAs = (u) => {
  User.findById.mockReturnValue(query(u));
  return { Authorization: `Bearer ${tokenFor(u._id)}` };
};

const student = user(ID.student, 'student');
const owner = user(ID.instructor, 'instructor');
const otherInstructor = user(ID.student2, 'instructor');
const admin = user(ID.admin, 'admin');

const QUIZ_ID = '64b0000000000000000000d1';
const ownCourse = () => ({ _id: ID.course, instructor: ID.instructor });

const validQuestion = (over = {}) => ({
  question: 'What is 2 + 2?',
  options: ['3', '4', '5'],
  correctAnswer: 1,
  explanation: 'Basic arithmetic',
  marks: 2,
  ...over,
});
const validQuiz = (over = {}) => ({
  courseId: ID.course,
  title: 'Chapter 1 quiz',
  passingScore: 60,
  timeLimit: 600,
  questions: [validQuestion()],
  ...over,
});

beforeEach(() => jest.resetAllMocks());

describe('GET /api/quizzes/course/:courseId/manage', () => {
  const storedQuiz = () => ({
    toObject: () => ({
      _id: QUIZ_ID,
      title: 'Q',
      questions: [{ question: 'a', options: ['x', 'y'], correctAnswer: 1, explanation: 'because' }],
      attempts: [{ userId: 's1', answers: [0], score: 0 }, { userId: 's2', answers: [1], score: 100 }],
    }),
  });

  test('the course\'s instructor gets correct answers, an attempt count, and no student attempts', async () => {
    const headers = loginAs(owner);
    Course.findById.mockResolvedValue(ownCourse());
    Quiz.find.mockResolvedValue([storedQuiz()]);
    const res = await request(app).get(`/api/quizzes/course/${ID.course}/manage`).set(headers);
    expect(res.status).toBe(200);
    const q = res.body.quizzes[0];
    expect(q.questions[0].correctAnswer).toBe(1);
    expect(q.questions[0].explanation).toBe('because');
    expect(q.attemptCount).toBe(2);
    expect(q.attempts).toBeUndefined();
  });

  test('another instructor is refused', async () => {
    const headers = loginAs(otherInstructor);
    Course.findById.mockResolvedValue(ownCourse());
    const res = await request(app).get(`/api/quizzes/course/${ID.course}/manage`).set(headers);
    expect(res.status).toBe(403);
    expect(Quiz.find).not.toHaveBeenCalled();
  });

  test('students are refused by the role check', async () => {
    const res = await request(app).get(`/api/quizzes/course/${ID.course}/manage`).set(loginAs(student));
    expect(res.status).toBe(403);
  });

  test('admins can read any course\'s quizzes', async () => {
    const headers = loginAs(admin);
    Course.findById.mockResolvedValue(ownCourse());
    Quiz.find.mockResolvedValue([]);
    expect((await request(app).get(`/api/quizzes/course/${ID.course}/manage`).set(headers)).status).toBe(200);
  });
});

describe('POST /api/quizzes', () => {
  const post = (body, who = owner) => {
    const headers = loginAs(who);
    Course.findById.mockResolvedValue(ownCourse());
    Quiz.create.mockImplementation(async (d) => ({ _id: QUIZ_ID, ...d }));
    return request(app).post('/api/quizzes').set(headers).send(body);
  };

  test('creates a quiz from valid input and only stores whitelisted, trimmed fields', async () => {
    const res = await post(
      validQuiz({ title: '  Chapter 1  ', attempts: [{ userId: 'x', score: 100 }], _id: 'evil', questions: [validQuestion({ question: '  Q?  ', options: [' a ', ' b '] , correctAnswer: 0 })] })
    );
    expect(res.status).toBe(201);
    const saved = Quiz.create.mock.calls[0][0];
    expect(saved.title).toBe('Chapter 1');
    expect(saved.courseId).toBe(ID.course);
    expect(saved.attempts).toBeUndefined();
    expect(saved._id).toBeUndefined();
    expect(saved.questions[0].question).toBe('Q?');
    expect(saved.questions[0].options).toEqual(['a', 'b']);
  });

  test('another instructor cannot add a quiz to this course', async () => {
    const res = await post(validQuiz(), otherInstructor);
    expect(res.status).toBe(403);
    expect(Quiz.create).not.toHaveBeenCalled();
  });

  test('rejects a missing/invalid courseId', async () => {
    expect((await post(validQuiz({ courseId: 'nope' }))).status).toBe(400);
  });

  const invalid = [
    ['no title', { title: '   ' }, /title is required/i],
    ['no questions', { questions: [] }, /at least one question/i],
    ['too many questions', { questions: Array.from({ length: 101 }, () => validQuestion()) }, /at most 100/i],
    ['blank question text', { questions: [validQuestion({ question: '  ' })] }, /Question 1: enter the question text/i],
    ['one option only', { questions: [validQuestion({ options: ['only'] })] }, /between 2 and 6/i],
    ['seven options', { questions: [validQuestion({ options: ['1', '2', '3', '4', '5', '6', '7'] })] }, /between 2 and 6/i],
    ['an empty option', { questions: [validQuestion({ options: ['a', ' '] })] }, /every answer option needs text/i],
    ['correct answer out of range', { questions: [validQuestion({ correctAnswer: 3 })] }, /choose which option is correct/i],
    ['correct answer not a number', { questions: [validQuestion({ correctAnswer: '1' })] }, /choose which option is correct/i],
    ['negative correct answer', { questions: [validQuestion({ correctAnswer: -1 })] }, /choose which option is correct/i],
    ['zero marks', { questions: [validQuestion({ marks: 0 })] }, /marks must be/i],
    ['passing score above 100', { passingScore: 150 }, /passing score/i],
    ['passing score not a number', { passingScore: 'high' }, /passing score/i],
    ['time limit too short', { timeLimit: 5 }, /time limit/i],
    ['time limit not a whole number', { timeLimit: 90.5 }, /time limit/i],
  ];
  test.each(invalid)('rejects %s with a specific message', async (_name, override, message) => {
    const res = await post(validQuiz(override));
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(message);
    expect(Quiz.create).not.toHaveBeenCalled();
  });

  test('the error names the offending question', async () => {
    const res = await post(validQuiz({ questions: [validQuestion(), validQuestion({ options: ['x', 'y'], correctAnswer: 5 })] }));
    expect(res.body.message).toMatch(/^Question 2:/);
  });
});

describe('PUT /api/quizzes/:id', () => {
  const stored = () => ({
    _id: QUIZ_ID,
    courseId: ID.course,
    set: jest.fn(),
    save: jest.fn().mockResolvedValue(),
    toObject: () => ({ _id: QUIZ_ID, title: 'Renamed', attempts: [{ userId: 's1', answers: [0] }, { userId: 's2', answers: [1] }] }),
  });

  test('the owner can edit; attempts and other server-owned fields cannot be set', async () => {
    const headers = loginAs(owner);
    const doc = stored();
    Quiz.findById.mockResolvedValue(doc);
    Course.findById.mockResolvedValue(ownCourse());
    const res = await request(app)
      .put(`/api/quizzes/${QUIZ_ID}`)
      .set(headers)
      .send({ title: 'Renamed', passingScore: 80, attempts: [], courseId: ID.student2 });
    expect(res.status).toBe(200);
    expect(doc.set).toHaveBeenCalledWith({ title: 'Renamed', passingScore: 80 });
    expect(doc.save).toHaveBeenCalled();
    // the response never includes other students' attempts, only a count
    expect(res.body.quiz.attempts).toBeUndefined();
    expect(res.body.quiz.attemptCount).toBe(2);
  });

  test('edits are validated too', async () => {
    const headers = loginAs(owner);
    const doc = stored();
    Quiz.findById.mockResolvedValue(doc);
    Course.findById.mockResolvedValue(ownCourse());
    const res = await request(app)
      .put(`/api/quizzes/${QUIZ_ID}`)
      .set(headers)
      .send({ questions: [validQuestion({ correctAnswer: 9 })] });
    expect(res.status).toBe(400);
    expect(doc.save).not.toHaveBeenCalled();
  });

  test('another instructor cannot edit it', async () => {
    const headers = loginAs(otherInstructor);
    Quiz.findById.mockResolvedValue(stored());
    Course.findById.mockResolvedValue(ownCourse());
    const res = await request(app).put(`/api/quizzes/${QUIZ_ID}`).set(headers).send({ title: 'hijack' });
    expect(res.status).toBe(403);
  });

  test('a missing quiz is 404', async () => {
    const headers = loginAs(owner);
    Quiz.findById.mockResolvedValue(null);
    expect((await request(app).put(`/api/quizzes/${QUIZ_ID}`).set(headers).send({ title: 'x' })).status).toBe(404);
  });

  test('a quiz whose course was deleted can only be edited by an admin', async () => {
    Quiz.findById.mockResolvedValue(stored());
    Course.findById.mockResolvedValue(null);
    expect((await request(app).put(`/api/quizzes/${QUIZ_ID}`).set(loginAs(owner)).send({ title: 'x' })).status).toBe(403);
    expect((await request(app).put(`/api/quizzes/${QUIZ_ID}`).set(loginAs(admin)).send({ title: 'x' })).status).toBe(200);
  });
});

describe('DELETE /api/quizzes/:id', () => {
  test('deleting removes the quiz and its recorded scores from student progress', async () => {
    const headers = loginAs(owner);
    const doc = { _id: QUIZ_ID, courseId: ID.course, deleteOne: jest.fn().mockResolvedValue() };
    Quiz.findById.mockResolvedValue(doc);
    Course.findById.mockResolvedValue(ownCourse());
    Progress.updateMany.mockResolvedValue({});
    const res = await request(app).delete(`/api/quizzes/${QUIZ_ID}`).set(headers);
    expect(res.status).toBe(200);
    expect(Progress.updateMany).toHaveBeenCalledWith(
      { 'quizScores.quizId': QUIZ_ID },
      { $pull: { quizScores: { quizId: QUIZ_ID } } }
    );
    expect(doc.deleteOne).toHaveBeenCalled();
  });

  test('another instructor cannot delete it', async () => {
    const headers = loginAs(otherInstructor);
    const doc = { _id: QUIZ_ID, courseId: ID.course, deleteOne: jest.fn() };
    Quiz.findById.mockResolvedValue(doc);
    Course.findById.mockResolvedValue(ownCourse());
    const res = await request(app).delete(`/api/quizzes/${QUIZ_ID}`).set(headers);
    expect(res.status).toBe(403);
    expect(doc.deleteOne).not.toHaveBeenCalled();
    expect(Progress.updateMany).not.toHaveBeenCalled();
  });

  test('students are refused by the role check', async () => {
    expect((await request(app).delete(`/api/quizzes/${QUIZ_ID}`).set(loginAs(student))).status).toBe(403);
  });
});
