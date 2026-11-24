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
const Enrollment = require('../models/Enrollment');
const Progress = require('../models/Progress');
const Review = require('../models/Review');
const Quiz = require('../models/Quiz');
const Certificate = require('../models/Certificate');

// Authenticate subsequent requests as `u` (protect() looks the user up by id from the JWT).
const loginAs = (u) => {
  User.findById.mockReturnValue(query(u));
  return { Authorization: `Bearer ${tokenFor(u._id)}` };
};

const student = user(ID.student, 'student');
const instructor = user(ID.instructor, 'instructor');
const admin = user(ID.admin, 'admin');

beforeEach(() => {
  jest.resetAllMocks();
  delete process.env.ALLOW_DEMO_ENROLLMENT;
});

describe('userId-in-URL routes only serve the owner (or an admin)', () => {
  test('student cannot read another user\'s progress', async () => {
    const res = await request(app).get(`/api/progress/${ID.student2}/${ID.course}`).set(loginAs(student));
    expect(res.status).toBe(403);
    expect(Progress.findOne).not.toHaveBeenCalled();
  });

  test('student can read their own progress', async () => {
    const headers = loginAs(student);
    Progress.findOne.mockResolvedValue({ _id: 'p1' });
    const res = await request(app).get(`/api/progress/${ID.student}/${ID.course}`).set(headers);
    expect(res.status).toBe(200);
  });

  test('admin can read anyone\'s progress', async () => {
    const headers = loginAs(admin);
    Progress.findOne.mockResolvedValue({ _id: 'p1' });
    const res = await request(app).get(`/api/progress/${ID.student}/${ID.course}`).set(headers);
    expect(res.status).toBe(200);
  });

  test('student cannot write another user\'s progress', async () => {
    const res = await request(app)
      .put(`/api/progress/${ID.student2}/${ID.course}`)
      .set(loginAs(student))
      .send({ lastLectureId: ID.lecture1 });
    expect(res.status).toBe(403);
    expect(Progress.create).not.toHaveBeenCalled();
  });

  test('student cannot list another user\'s enrollments', async () => {
    const res = await request(app).get(`/api/enrollments/user/${ID.student2}`).set(loginAs(student));
    expect(res.status).toBe(403);
    expect(Enrollment.find).not.toHaveBeenCalled();
  });

  test('student cannot list another user\'s certificates', async () => {
    const res = await request(app).get(`/api/certificates/user/${ID.student2}`).set(loginAs(student));
    expect(res.status).toBe(403);
    expect(Certificate.find).not.toHaveBeenCalled();
  });

  test('only admins can set enrollment progress directly', async () => {
    const res = await request(app).put('/api/enrollments/abc/progress').set(loginAs(student)).send({ progress: 100 });
    expect(res.status).toBe(403);
  });

  test('another user only sees the public profile fields, never reset-token fields', async () => {
    const q = query({ name: 'Other', avatar: '' });
    User.findById.mockReturnValueOnce(query(student)).mockReturnValueOnce(q);
    const res = await request(app)
      .get(`/api/users/${ID.student2}`)
      .set({ Authorization: `Bearer ${tokenFor(ID.student)}` });
    expect(res.status).toBe(200);
    expect(q.select).toHaveBeenCalledWith('name avatar bio headline role');
  });

  test('own profile excludes password and reset-token fields', async () => {
    const q = query({ name: 'Me' });
    User.findById.mockReturnValueOnce(query(student)).mockReturnValueOnce(q);
    await request(app).get(`/api/users/${ID.student}`).set({ Authorization: `Bearer ${tokenFor(ID.student)}` });
    expect(q.select).toHaveBeenCalledWith('-password -resetPasswordToken -resetPasswordExpire -tokenVersion');
  });
});

describe('completing lectures / earning certificates', () => {
  const course = {
    _id: ID.course,
    title: 'Intro to Testing',
    sections: [{ lectures: [{ _id: ID.lecture1 }, { _id: ID.lecture2 }] }],
  };

  test('refuses when the student is not enrolled', async () => {
    const headers = loginAs(student);
    Course.findById.mockResolvedValue(course);
    Enrollment.findOne.mockResolvedValue(null);
    const res = await request(app)
      .post('/api/progress/complete-lecture')
      .set(headers)
      .send({ courseId: ID.course, lectureId: ID.lecture1 });
    expect(res.status).toBe(403);
    expect(Progress.create).not.toHaveBeenCalled();
    expect(Certificate.create).not.toHaveBeenCalled();
  });

  test('refuses a lecture id that is not part of the course', async () => {
    const headers = loginAs(student);
    Course.findById.mockResolvedValue(course);
    Enrollment.findOne.mockResolvedValue({ _id: 'e1' });
    const res = await request(app)
      .post('/api/progress/complete-lecture')
      .set(headers)
      .send({ courseId: ID.course, lectureId: ID.foreignLecture });
    expect(res.status).toBe(400);
  });

  test('rejects malformed ids', async () => {
    const res = await request(app)
      .post('/api/progress/complete-lecture')
      .set(loginAs(student))
      .send({ courseId: 'nope', lectureId: { $ne: 1 } });
    expect(res.status).toBe(400);
  });

  const progressDoc = () => ({
    _id: 'p1',
    userId: ID.student,
    courseId: ID.course,
    completedLectures: [ID.lecture1],
    certificateIssued: false,
    save: jest.fn().mockResolvedValue(),
  });

  const arrange = (claim) => {
    const headers = loginAs(student);
    Course.findById.mockResolvedValue(course);
    Enrollment.findOne.mockResolvedValue({ _id: 'e1' });
    Enrollment.findOneAndUpdate.mockResolvedValue({});
    User.findOneAndUpdate.mockResolvedValue({});
    User.findByIdAndUpdate.mockResolvedValue({});
    Progress.findOne.mockResolvedValue(progressDoc());
    Progress.findOneAndUpdate.mockResolvedValue(claim);
    Certificate.create.mockResolvedValue({ _id: 'c1', verificationCode: 'ABC' });
    return headers;
  };

  test('finishing the last lecture issues exactly one certificate with a title snapshot', async () => {
    const headers = arrange({ _id: 'p1' });
    const res = await request(app)
      .post('/api/progress/complete-lecture')
      .set(headers)
      .send({ courseId: ID.course, lectureId: ID.lecture2 });
    expect(res.status).toBe(200);
    expect(res.body.progress.overallProgress).toBe(100);
    expect(Certificate.create).toHaveBeenCalledTimes(1);
    expect(Certificate.create).toHaveBeenCalledWith(
      expect.objectContaining({ courseTitle: 'Intro to Testing', courseId: ID.course })
    );
  });

  test('a concurrent request that loses the claim does not issue a second certificate', async () => {
    const headers = arrange(null);
    const res = await request(app)
      .post('/api/progress/complete-lecture')
      .set(headers)
      .send({ courseId: ID.course, lectureId: ID.lecture2 });
    expect(res.status).toBe(200);
    expect(Certificate.create).not.toHaveBeenCalled();
  });

  test('completing only part of the course does not issue a certificate', async () => {
    const headers = loginAs(student);
    Course.findById.mockResolvedValue(course);
    Enrollment.findOne.mockResolvedValue({ _id: 'e1' });
    Enrollment.findOneAndUpdate.mockResolvedValue({});
    User.findOneAndUpdate.mockResolvedValue({});
    Progress.findOne.mockResolvedValue({ ...progressDoc(), completedLectures: [] });
    const res = await request(app)
      .post('/api/progress/complete-lecture')
      .set(headers)
      .send({ courseId: ID.course, lectureId: ID.lecture1 });
    expect(res.body.progress.overallProgress).toBe(50);
    expect(Certificate.create).not.toHaveBeenCalled();
  });
});

describe('enrolling', () => {
  const published = (extra = {}) => ({ _id: ID.course, status: 'published', price: 0, instructor: ID.instructor, ...extra });

  const happyPathMocks = () => {
    Enrollment.findOne.mockResolvedValue(null);
    Enrollment.create.mockResolvedValue({ _id: 'e1' });
    Progress.findOneAndUpdate.mockResolvedValue({});
    Course.findByIdAndUpdate.mockResolvedValue({});
    User.findByIdAndUpdate.mockResolvedValue({});
  };

  test('draft courses cannot be enrolled in', async () => {
    const headers = loginAs(student);
    Course.findById.mockResolvedValue(published({ status: 'draft' }));
    const res = await request(app).post('/api/enrollments').set(headers).send({ courseId: ID.course });
    expect(res.status).toBe(404);
    expect(Enrollment.create).not.toHaveBeenCalled();
  });

  test('paid courses are refused while no payment provider exists', async () => {
    const headers = loginAs(student);
    Course.findById.mockResolvedValue(published({ price: 49 }));
    const res = await request(app).post('/api/enrollments').set(headers).send({ courseId: ID.course });
    expect(res.status).toBe(402);
    expect(Enrollment.create).not.toHaveBeenCalled();
  });

  test('with ALLOW_DEMO_ENROLLMENT=true a paid course enrolls as pending with amountPaid 0', async () => {
    process.env.ALLOW_DEMO_ENROLLMENT = 'true';
    const headers = loginAs(student);
    Course.findById.mockResolvedValue(published({ price: 49 }));
    happyPathMocks();
    const res = await request(app).post('/api/enrollments').set(headers).send({ courseId: ID.course });
    expect(res.status).toBe(201);
    expect(Enrollment.create).toHaveBeenCalledWith(
      expect.objectContaining({ paymentStatus: 'pending', amountPaid: 0 })
    );
  });

  test('free published course enrolls and increments studentsCount atomically', async () => {
    const headers = loginAs(student);
    Course.findById.mockResolvedValue(published());
    happyPathMocks();
    const res = await request(app).post('/api/enrollments').set(headers).send({ courseId: ID.course });
    expect(res.status).toBe(201);
    expect(Course.findByIdAndUpdate).toHaveBeenCalledWith(ID.course, { $inc: { studentsCount: 1 } });
  });

  test('instructors cannot enroll in their own course', async () => {
    const headers = loginAs(instructor);
    Course.findById.mockResolvedValue(published());
    const res = await request(app).post('/api/enrollments').set(headers).send({ courseId: ID.course });
    expect(res.status).toBe(400);
  });

  test('a duplicate-key race returns a friendly 400 instead of a 500', async () => {
    const headers = loginAs(student);
    Course.findById.mockResolvedValue(published());
    Enrollment.findOne.mockResolvedValue(null);
    Enrollment.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 11000 }));
    const res = await request(app).post('/api/enrollments').set(headers).send({ courseId: ID.course });
    expect(res.status).toBe(400);
  });
});

describe('reviews', () => {
  test('only enrolled students can review', async () => {
    const headers = loginAs(student);
    Course.findById.mockResolvedValue({ _id: ID.course });
    Enrollment.findOne.mockResolvedValue(null);
    const res = await request(app).post('/api/reviews').set(headers).send({ courseId: ID.course, rating: 5, comment: 'x' });
    expect(res.status).toBe(403);
    expect(Review.create).not.toHaveBeenCalled();
  });

  test('rating must be a whole number from 1 to 5', async () => {
    const headers = loginAs(student);
    const res = await request(app).post('/api/reviews').set(headers).send({ courseId: ID.course, rating: 9 });
    expect(res.status).toBe(400);
    expect(Review.create).not.toHaveBeenCalled();
  });

  test('an enrolled student can post a review', async () => {
    const headers = loginAs(student);
    Course.findById.mockResolvedValue({ _id: ID.course });
    Enrollment.findOne.mockResolvedValue({ _id: 'e1' });
    Review.findOne.mockResolvedValue(null);
    Review.create.mockResolvedValue({ _id: 'r1' });
    Review.find.mockResolvedValue([{ rating: 5 }]);
    Course.findByIdAndUpdate.mockResolvedValue({});
    const res = await request(app).post('/api/reviews').set(headers).send({ courseId: ID.course, rating: 5, comment: 'Great' });
    expect(res.status).toBe(201);
  });
});

describe('GET /api/courses/:id never leaks paid content', () => {
  const doc = (status = 'published') => ({
    _id: ID.course,
    status,
    instructor: { _id: ID.instructor, name: 'Teacher' },
    toObject: () => ({
      _id: ID.course,
      title: 'T',
      sections: [
        {
          _id: 's1',
          lectures: [
            { _id: ID.lecture1, title: 'Free preview', videoUrl: 'https://v/preview', preview: true, resources: [{ url: 'r1' }] },
            { _id: ID.lecture2, title: 'Paid lecture', videoUrl: 'https://v/paid', preview: false, resources: [{ url: 'r2' }] },
          ],
        },
      ],
    }),
  });

  test('anonymous visitors only get preview-lecture video URLs', async () => {
    Course.findById.mockReturnValue(query(doc()));
    const res = await request(app).get(`/api/courses/${ID.course}`);
    expect(res.status).toBe(200);
    const [preview, paid] = res.body.course.sections[0].lectures;
    expect(preview.videoUrl).toBe('https://v/preview');
    expect(paid.videoUrl).toBe('');
    expect(paid.resources).toEqual([]);
    expect(res.body.hasFullAccess).toBe(false);
    expect(JSON.stringify(res.body)).not.toContain('https://v/paid');
  });

  test('logged-in but not enrolled is treated like anonymous', async () => {
    const headers = loginAs(student);
    Course.findById.mockReturnValue(query(doc()));
    Enrollment.findOne.mockResolvedValue(null);
    const res = await request(app).get(`/api/courses/${ID.course}`).set(headers);
    expect(JSON.stringify(res.body)).not.toContain('https://v/paid');
  });

  test('enrolled students get everything', async () => {
    const headers = loginAs(student);
    Course.findById.mockReturnValue(query(doc()));
    Enrollment.findOne.mockResolvedValue({ _id: 'e1' });
    const res = await request(app).get(`/api/courses/${ID.course}`).set(headers);
    expect(res.body.course.sections[0].lectures[1].videoUrl).toBe('https://v/paid');
    expect(res.body.hasFullAccess).toBe(true);
  });

  test('the course\'s own instructor gets everything', async () => {
    const headers = loginAs(instructor);
    Course.findById.mockReturnValue(query(doc()));
    const res = await request(app).get(`/api/courses/${ID.course}`).set(headers);
    expect(res.body.course.sections[0].lectures[1].videoUrl).toBe('https://v/paid');
  });

  test('draft courses are 404 for the public and visible to the owner', async () => {
    Course.findById.mockReturnValue(query(doc('draft')));
    expect((await request(app).get(`/api/courses/${ID.course}`)).status).toBe(404);

    const headers = loginAs(instructor);
    Course.findById.mockReturnValue(query(doc('draft')));
    expect((await request(app).get(`/api/courses/${ID.course}`).set(headers)).status).toBe(200);
  });
});

describe('GET /api/courses listing', () => {
  const arrange = () => {
    const q = query([]);
    Course.find.mockReturnValue(q);
    Course.countDocuments.mockResolvedValue(0);
    return q;
  };

  test('?status=draft is ignored for the public', async () => {
    arrange();
    await request(app).get('/api/courses?status=draft');
    expect(Course.find.mock.calls[0][0].status).toBe('published');
  });

  test('?status=all is ignored for non-admins', async () => {
    arrange();
    await request(app).get('/api/courses?status=all').set(loginAs(student));
    expect(Course.find.mock.calls[0][0].status).toBe('published');
  });

  test('admins can list every status', async () => {
    arrange();
    await request(app).get('/api/courses?status=all').set(loginAs(admin));
    expect(Course.find.mock.calls[0][0].status).toBeUndefined();
  });

  test('page size is capped at 50', async () => {
    const q = arrange();
    await request(app).get('/api/courses?limit=100000');
    expect(q.limit).toHaveBeenCalledWith(50);
  });

  test('unknown sort fields fall back to newest first', async () => {
    const q = arrange();
    await request(app).get('/api/courses?sort=password');
    expect(q.sort).toHaveBeenCalledWith('-createdAt');
  });

  test('operator injection in filters is neutralised', async () => {
    arrange();
    await request(app).get('/api/courses?category[$ne]=x&level[$regex]=.*');
    const filter = Course.find.mock.calls[0][0];
    expect(filter.category).toBeUndefined();
    expect(filter.level).toBeUndefined();
  });

  test('the instructor listing never includes sections (video URLs)', async () => {
    const q = query([]);
    Course.find.mockReturnValue(q);
    await request(app).get(`/api/courses/instructor/${ID.instructor}`);
    expect(q.select).toHaveBeenCalledWith('-sections');
    expect(Course.find.mock.calls[0][0].status).toBe('published');
  });
});

describe('creating and editing courses', () => {
  const courseDoc = (extra = {}) => ({
    _id: ID.course,
    instructor: ID.instructor,
    status: 'draft',
    sections: [{ lectures: [{ _id: ID.lecture1 }] }],
    set: jest.fn(),
    save: jest.fn().mockResolvedValue(),
    deleteOne: jest.fn().mockResolvedValue(),
    ...extra,
  });

  test('server-owned fields in the body are ignored on update', async () => {
    const headers = loginAs(instructor);
    const doc = courseDoc();
    Course.findById.mockResolvedValue(doc);
    const res = await request(app)
      .put(`/api/courses/${ID.course}`)
      .set(headers)
      .send({ title: 'New title', rating: { average: 5, count: 999 }, studentsCount: 9999, instructor: ID.student2, reviews: ['x'] });
    expect(res.status).toBe(200);
    expect(doc.set).toHaveBeenCalledWith({ title: 'New title' });
    expect(doc.save).toHaveBeenCalled(); // save() (not findByIdAndUpdate) so the pre-save hook recomputes totals
  });

  test('server-owned fields are ignored on create too', async () => {
    const headers = loginAs(instructor);
    Course.create.mockResolvedValue({ _id: 'new' });
    await request(app)
      .post('/api/courses')
      .set(headers)
      .send({ title: 'Brand new', description: 'd', category: 'c', price: 0, studentsCount: 500, rating: { average: 5 }, instructor: ID.student2 });
    const created = Course.create.mock.calls[0][0];
    expect(created.studentsCount).toBeUndefined();
    expect(created.rating).toBeUndefined();
    expect(created.instructor).toBe(ID.instructor);
  });

  test('a course without lectures cannot be published', async () => {
    const headers = loginAs(instructor);
    const doc = courseDoc({ sections: [] });
    Course.findById.mockResolvedValue(doc);
    const res = await request(app).put(`/api/courses/${ID.course}`).set(headers).send({ status: 'published' });
    expect(res.status).toBe(400);
    expect(doc.save).not.toHaveBeenCalled();
  });

  test('a course with a lecture can be published', async () => {
    const headers = loginAs(instructor);
    const doc = courseDoc();
    Course.findById.mockResolvedValue(doc);
    const res = await request(app).put(`/api/courses/${ID.course}`).set(headers).send({ status: 'published' });
    expect(res.status).toBe(200);
  });

  test('another instructor cannot edit or delete the course', async () => {
    const other = user(ID.student2, 'instructor');
    const headers = loginAs(other);
    Course.findById.mockResolvedValue(courseDoc());
    expect((await request(app).put(`/api/courses/${ID.course}`).set(headers).send({ title: 'hijack' })).status).toBe(403);
    expect((await request(app).delete(`/api/courses/${ID.course}`).set(headers)).status).toBe(403);
  });

  test('deleting a course cascades to enrollments, progress, reviews, quizzes and user references', async () => {
    const headers = loginAs(instructor);
    const doc = courseDoc();
    Course.findById.mockResolvedValue(doc);
    [Enrollment.deleteMany, Progress.deleteMany, Review.deleteMany, Quiz.deleteMany, User.updateMany].forEach((m) =>
      m.mockResolvedValue({})
    );
    const res = await request(app).delete(`/api/courses/${ID.course}`).set(headers);
    expect(res.status).toBe(200);
    [Enrollment, Progress, Review, Quiz].forEach((M) => expect(M.deleteMany).toHaveBeenCalledWith({ courseId: ID.course }));
    expect(User.updateMany).toHaveBeenCalled();
    expect(Certificate.deleteMany).not.toHaveBeenCalled(); // certificates are kept
    expect(doc.deleteOne).toHaveBeenCalled();
  });

  test('lecture edits only accept lecture fields', async () => {
    const headers = loginAs(instructor);
    const lecture = { title: 'old' };
    const doc = courseDoc({ sections: [{ lectures: { id: () => lecture } }] });
    Course.findById.mockResolvedValue(doc);
    await request(app)
      .put(`/api/courses/${ID.course}/lessons/${ID.lecture1}`)
      .set(headers)
      .send({ title: 'new', videoUrl: 'https://v', _id: 'evil', hacked: true });
    expect(lecture).toEqual({ title: 'new', videoUrl: 'https://v' });
  });
});

describe('quizzes', () => {
  test('quizzes are hidden from users who are not enrolled', async () => {
    const headers = loginAs(student);
    Course.findById.mockResolvedValue({ _id: ID.course, instructor: ID.instructor });
    Enrollment.findOne.mockResolvedValue(null);
    const res = await request(app).get(`/api/quizzes/course/${ID.course}`).set(headers);
    expect(res.status).toBe(403);
    expect(Quiz.find).not.toHaveBeenCalled();
  });

  test('submitting requires enrollment', async () => {
    const headers = loginAs(student);
    Quiz.findById.mockResolvedValue({ _id: 'q1', courseId: ID.course, questions: [{ correctAnswer: 0, marks: 1 }] });
    Enrollment.findOne.mockResolvedValue(null);
    const res = await request(app).post('/api/quizzes/q1/submit').set(headers).send({ answers: [0] });
    expect(res.status).toBe(403);
  });

  test('malformed answers return 400 rather than crashing', async () => {
    const headers = loginAs(student);
    Quiz.findById.mockResolvedValue({ _id: 'q1', courseId: ID.course, questions: [{ correctAnswer: 0, marks: 1 }] });
    Enrollment.findOne.mockResolvedValue({ _id: 'e1' });
    const res = await request(app).post('/api/quizzes/q1/submit').set(headers).send({ answers: 'oops' });
    expect(res.status).toBe(400);
  });

  test('an enrolled student gets a scored result', async () => {
    const headers = loginAs(student);
    const quiz = {
      _id: 'q1',
      courseId: ID.course,
      passingScore: 50,
      questions: [
        { question: 'a', options: ['x', 'y'], correctAnswer: 1, marks: 1, explanation: '' },
        { question: 'b', options: ['x', 'y'], correctAnswer: 0, marks: 1, explanation: '' },
      ],
      attempts: [],
      save: jest.fn().mockResolvedValue(),
    };
    Quiz.findById.mockResolvedValue(quiz);
    Enrollment.findOne.mockResolvedValue({ _id: 'e1' });
    Progress.findOne.mockResolvedValue({ quizScores: [], save: jest.fn().mockResolvedValue() });
    const res = await request(app).post('/api/quizzes/q1/submit').set(headers).send({ answers: [1, 1] });
    expect(res.status).toBe(200);
    expect(res.body.score).toBe(50);
    expect(res.body.passed).toBe(true);
  });
});

describe('basics still work', () => {
  test('health check', async () => {
    expect((await request(app).get('/api/health')).status).toBe(200);
  });

  test('protected routes need a token', async () => {
    expect((await request(app).get(`/api/progress/${ID.student}`)).status).toBe(401);
  });
});
