process.env.JWT_SECRET = 'test-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
process.env.NODE_ENV = 'test';
// The central error handler logs every error it formats; keep test output readable.
jest.spyOn(console, 'error').mockImplementation(() => {});
