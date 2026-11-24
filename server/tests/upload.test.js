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
// The real multer runs; only the network call to Cloudinary is faked.
jest.mock('../config/cloudinary', () => ({ uploader: { upload_stream: jest.fn(), destroy: jest.fn() } }));

const { Writable } = require('stream');
const request = require('supertest');
const app = require('../server');
const { query, tokenFor, ID, user } = require('./helpers');

const User = require('../models/User');
const cloudinary = require('../config/cloudinary');

const loginAs = (u) => {
  User.findById.mockReturnValue(query(u));
  return { Authorization: `Bearer ${tokenFor(u._id)}` };
};
const instructor = user(ID.instructor, 'instructor');
const student = user(ID.student, 'student');

let uploadedBytes;
let createdStreams;
// A stand-in for cloudinary.uploader.upload_stream: collects what is streamed to it, then "finishes".
const fakeCloudinary = ({ failWith } = {}) => {
  cloudinary.uploader.upload_stream.mockImplementation((options, callback) => {
    const chunks = [];
    const stream = new Writable({
      write(chunk, _enc, cb) { chunks.push(chunk); cb(); },
      final(cb) {
        uploadedBytes = Buffer.concat(chunks);
        if (failWith) callback(failWith);
        else callback(null, { secure_url: `https://res.cloudinary.com/demo/image/upload/${options.public_id}.png`, public_id: `${options.folder}/${options.public_id}`, bytes: uploadedBytes.length });
        cb();
      },
    });
    createdStreams.push(stream);
    return stream;
  });
};

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const send = (buf = PNG, file = { filename: 'cover.png', contentType: 'image/png' }, field = 'thumbnail') =>
  request(app).post('/api/uploads/thumbnail').set(loginAs(instructor)).attach(field, buf, file);

beforeEach(() => {
  jest.resetAllMocks();
  uploadedBytes = undefined;
  createdStreams = [];
  fakeCloudinary();
});

describe('POST /api/uploads/thumbnail', () => {
  test('streams the image to Cloudinary and returns the hosted URL', async () => {
    const res = await send();
    expect(res.status).toBe(200);
    expect(res.body.url).toMatch(/^https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/[0-9a-f-]{36}\.png$/);
    expect(res.body.publicId).toMatch(/^lms\/thumbnails\/[0-9a-f-]{36}$/);
    expect(uploadedBytes.equals(PNG)).toBe(true); // the bytes arrive intact
  });

  test('Cloudinary only receives server-chosen parameters, never the client\'s filename', async () => {
    const res = await send(PNG, { filename: 'a&b=c" --evil.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    const [options] = cloudinary.uploader.upload_stream.mock.calls[0];
    expect(Object.keys(options).sort()).toEqual(['folder', 'public_id', 'resource_type']);
    expect(options.folder).toBe('lms/thumbnails');
    expect(options.resource_type).toBe('image');
    expect(options.public_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(options)).not.toContain('evil');
  });

  test.each([
    ['a text file', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' }],
    ['an SVG (can carry scripts)', Buffer.from('<svg/>'), { filename: 'a.svg', contentType: 'image/svg+xml' }],
    ['a GIF', Buffer.from('GIF89a'), { filename: 'a.gif', contentType: 'image/gif' }],
    ['an executable', Buffer.from('MZ'), { filename: 'a.exe', contentType: 'application/octet-stream' }],
  ])('rejects %s with a clear 400 and never contacts Cloudinary', async (_n, buf, file) => {
    const res = await send(buf, file);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/JPG, PNG or WEBP/);
    expect(cloudinary.uploader.upload_stream).not.toHaveBeenCalled();
  });

  test('rejects files over 5MB with a 400 and does not hang', async () => {
    const res = await send(Buffer.alloc(5 * 1024 * 1024 + 10, 1));
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/too large/i);
    expect(createdStreams[0].destroyed).toBe(true); // nothing keeps streaming to Cloudinary
    expect(cloudinary.uploader.destroy).not.toHaveBeenCalled(); // and there was no completed upload to delete
  });

  test('accepts a file just under the limit', async () => {
    const res = await send(Buffer.alloc(5 * 1024 * 1024 - 10, 1));
    expect(res.status).toBe(200);
    expect(uploadedBytes.length).toBe(5 * 1024 * 1024 - 10);
  });

  test('a request with no file is a 400', async () => {
    const res = await request(app).post('/api/uploads/thumbnail').set(loginAs(instructor)).field('note', 'hi');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/no image file/i);
  });

  test('a file under the wrong form field is rejected', async () => {
    const res = await send(PNG, { filename: 'a.png', contentType: 'image/png' }, 'image');
    expect(res.status).toBe(400);
  });

  test('a Cloudinary failure produces an error response instead of hanging', async () => {
    fakeCloudinary({ failWith: new Error('Cloudinary is down') });
    const res = await send();
    expect(res.status).toBe(500);
  });

  test('a client that disconnects mid-upload does not leave a Cloudinary stream open', async () => {
    const http = require('http');
    const server = app.listen(0);
    try {
      const { port } = server.address();
      const boundary = '----testboundary';
      const head =
        `--${boundary}\r\nContent-Disposition: form-data; name="thumbnail"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`;
      User.findById.mockReturnValue(query(instructor));
      await new Promise((resolve) => {
        const req = http.request({
          port,
          method: 'POST',
          path: '/api/uploads/thumbnail',
          headers: {
            'content-type': `multipart/form-data; boundary=${boundary}`,
            'content-length': 1000000, // promises far more than we send
            authorization: `Bearer ${tokenFor(instructor._id)}`,
          },
        });
        req.on('error', () => {});
        req.write(head + 'x'.repeat(2000));
        setTimeout(() => { req.destroy(); resolve(); }, 150); // cut the connection part-way
      });
      await new Promise((r) => setTimeout(r, 300));
      expect(createdStreams.length).toBe(1);
      expect(createdStreams[0].destroyed).toBe(true);
    } finally {
      server.close();
    }
  });

  test('students and anonymous users cannot upload', async () => {
    const asStudent = await request(app)
      .post('/api/uploads/thumbnail')
      .set(loginAs(student))
      .attach('thumbnail', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(asStudent.status).toBe(403);
    const anonymous = await request(app)
      .post('/api/uploads/thumbnail')
      .attach('thumbnail', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(anonymous.status).toBe(401);
    expect(cloudinary.uploader.upload_stream).not.toHaveBeenCalled();
  });
});
