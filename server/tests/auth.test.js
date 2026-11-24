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

const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../server');
const { query, ID, user } = require('./helpers');

const User = require('../models/User');
const Enrollment = require('../models/Enrollment');

const ACCESS_SECRET = () => process.env.JWT_SECRET;
const REFRESH_SECRET = () => process.env.JWT_REFRESH_SECRET;

const refreshToken = (claims = {}) =>
  jwt.sign({ id: ID.student, tv: 0, typ: 'refresh', ...claims }, REFRESH_SECRET());
const accessToken = (claims = {}) => jwt.sign({ id: ID.student, ...claims }, ACCESS_SECRET());

// An endpoint that needs a valid access token and nothing else, for "does this token work?" checks.
const callProtected = (token) => {
  Enrollment.find.mockReturnValue(query([]));
  return request(app).get(`/api/enrollments/user/${ID.student}`).set({ Authorization: `Bearer ${token}` });
};

let student;
beforeEach(() => {
  jest.resetAllMocks();
  student = { ...user(ID.student, 'student'), tokenVersion: 0 };
  User.findById.mockReturnValue(query(student));
});

describe('POST /api/auth/refresh', () => {
  test('exchanges a valid refresh token for working access + refresh tokens', async () => {
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: refreshToken() });
    expect(res.status).toBe(200);

    const access = jwt.verify(res.body.accessToken, ACCESS_SECRET());
    expect(access.id).toBe(ID.student);
    const refresh = jwt.verify(res.body.refreshToken, REFRESH_SECRET());
    expect(refresh.typ).toBe('refresh');

    // and the new access token is actually accepted by protected routes
    expect((await callProtected(res.body.accessToken)).status).toBe(200);
  });

  test('accepts refresh tokens issued before this feature (no tv / typ claims)', async () => {
    const legacy = jwt.sign({ id: ID.student }, REFRESH_SECRET());
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: legacy });
    expect(res.status).toBe(200);
  });

  test('rejects garbage, missing and expired tokens', async () => {
    expect((await request(app).post('/api/auth/refresh').send({ refreshToken: 'nonsense' })).status).toBe(401);
    expect((await request(app).post('/api/auth/refresh').send({})).status).toBe(400);
    const expired = jwt.sign({ id: ID.student, tv: 0, typ: 'refresh' }, REFRESH_SECRET(), { expiresIn: -10 });
    expect((await request(app).post('/api/auth/refresh').send({ refreshToken: expired })).status).toBe(401);
  });

  test('an access token cannot be used as a refresh token', async () => {
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: accessToken() });
    expect(res.status).toBe(401);
  });

  test('a token explicitly typed as something other than refresh is refused', async () => {
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: refreshToken({ typ: 'access' }) });
    expect(res.status).toBe(401);
  });

  test('is refused for deactivated users', async () => {
    student.isActive = false;
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: refreshToken() });
    expect(res.status).toBe(401);
  });

  test('is refused once the user\'s tokens were revoked (token version bumped)', async () => {
    student.tokenVersion = 1;
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: refreshToken({ tv: 0 }) });
    expect(res.status).toBe(401);
  });

  test('is disabled if both secrets are identical (misconfiguration)', async () => {
    const saved = process.env.JWT_REFRESH_SECRET;
    process.env.JWT_REFRESH_SECRET = process.env.JWT_SECRET;
    try {
      const res = await request(app).post('/api/auth/refresh').send({ refreshToken: accessToken({ typ: 'refresh' }) });
      expect(res.status).toBe(503);
    } finally {
      process.env.JWT_REFRESH_SECRET = saved;
    }
  });
});

describe('access tokens and revocation', () => {
  test('legacy tokens (no tv claim) still work for users at version 0', async () => {
    delete student.tokenVersion;
    expect((await callProtected(accessToken())).status).toBe(200);
  });

  test('a token from before a revocation stops working', async () => {
    student.tokenVersion = 3;
    expect((await callProtected(accessToken({ tv: 2 }))).status).toBe(401);
    expect((await callProtected(accessToken({ tv: 3 }))).status).toBe(200);
  });

  test('a refresh-typed token cannot be used as a bearer token', async () => {
    // signed with the access secret on purpose, to prove the typ check alone blocks it
    const sneaky = jwt.sign({ id: ID.student, tv: 0, typ: 'refresh' }, ACCESS_SECRET());
    expect((await callProtected(sneaky)).status).toBe(401);
  });
});

describe('logout', () => {
  test('a normal logout does not revoke anything', async () => {
    const res = await request(app).post('/api/auth/logout').set({ Authorization: `Bearer ${accessToken()}` });
    expect(res.status).toBe(200);
    expect(User.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  test('allDevices:true bumps the token version', async () => {
    User.findByIdAndUpdate.mockResolvedValue({});
    const res = await request(app)
      .post('/api/auth/logout')
      .set({ Authorization: `Bearer ${accessToken()}` })
      .send({ allDevices: true });
    expect(res.status).toBe(200);
    expect(User.findByIdAndUpdate).toHaveBeenCalledWith(ID.student, { $inc: { tokenVersion: 1 } });
  });
});

describe('password changes revoke old sessions', () => {
  const withPasswordDoc = (overrides = {}) => {
    const doc = {
      ...student,
      password: 'hashed',
      comparePassword: jest.fn().mockResolvedValue(true),
      save: jest.fn().mockResolvedValue(),
      ...overrides,
    };
    User.findById.mockReturnValue(query(doc));
    return doc;
  };

  test('changing the password bumps the version and returns fresh working tokens', async () => {
    const doc = withPasswordDoc();
    const res = await request(app)
      .put('/api/auth/change-password')
      .set({ Authorization: `Bearer ${accessToken()}` })
      .send({ currentPassword: 'oldpass1', newPassword: 'newpass1' });

    expect(res.status).toBe(200);
    expect(doc.tokenVersion).toBe(1);
    expect(doc.save).toHaveBeenCalled();
    expect(jwt.verify(res.body.accessToken, ACCESS_SECRET()).tv).toBe(1);
    expect(jwt.verify(res.body.refreshToken, REFRESH_SECRET()).tv).toBe(1);
    // the old token (version 0) no longer works now that the stored version is 1
    expect((await callProtected(accessToken({ tv: 0 }))).status).toBe(401);
  });

  test('a wrong current password is a 400 (not 401, which would sign the user out)', async () => {
    const doc = withPasswordDoc({ comparePassword: jest.fn().mockResolvedValue(false) });
    const res = await request(app)
      .put('/api/auth/change-password')
      .set({ Authorization: `Bearer ${accessToken()}` })
      .send({ currentPassword: 'wrong', newPassword: 'newpass1' });
    expect(res.status).toBe(400);
    expect(doc.save).not.toHaveBeenCalled();
  });

  test('a missing current password is a 400 instead of a crash', async () => {
    withPasswordDoc();
    const res = await request(app)
      .put('/api/auth/change-password')
      .set({ Authorization: `Bearer ${accessToken()}` })
      .send({ newPassword: 'newpass1' });
    expect(res.status).toBe(400);
  });

  test('resetting a password bumps the version and issues tokens for the new version', async () => {
    const doc = {
      ...student,
      tokenVersion: 2,
      save: jest.fn().mockResolvedValue(),
      toSafeObject: () => ({ name: 'x' }),
    };
    User.findOne.mockResolvedValue(doc);
    const res = await request(app).put('/api/auth/reset-password/some-token').send({ password: 'newpass1' });
    expect(res.status).toBe(200);
    expect(doc.tokenVersion).toBe(3);
    expect(jwt.verify(res.body.accessToken, ACCESS_SECRET()).tv).toBe(3);
    expect(res.body.user.tokenVersion).toBeUndefined();
  });

  test('login issues tokens carrying the user\'s current token version', async () => {
    User.findOne.mockReturnValue(
      query({
        ...student,
        tokenVersion: 4,
        comparePassword: jest.fn().mockResolvedValue(true),
        toSafeObject: () => ({ name: 'x' }),
      })
    );
    const res = await request(app).post('/api/auth/login').send({ email: 'a@b.com', password: 'secret1' });
    expect(res.status).toBe(200);
    expect(jwt.verify(res.body.accessToken, ACCESS_SECRET()).tv).toBe(4);
  });
});

describe('POST /api/auth/forgot-password', () => {
  const emailService = require('../utils/emailService');
  const ANSWER = { success: true, message: 'If that email exists, a reset link has been sent' };

  test('responds without waiting for the email to be sent', async () => {
    User.findOne.mockResolvedValue({ ...student, save: jest.fn().mockResolvedValue() });
    emailService.sendPasswordResetEmail.mockReturnValue(new Promise(() => {})); // never finishes
    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'a@b.com' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(ANSWER);
    expect(emailService.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
  });

  test('gives the identical answer for an unknown address, and sends nothing', async () => {
    User.findOne.mockResolvedValue(null);
    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@b.com' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(ANSWER);
    expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
  });
});
