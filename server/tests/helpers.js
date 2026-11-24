const jwt = require('jsonwebtoken');

// A stand-in for a Mongoose model: every static the controllers use is a jest.fn().
const modelMock = () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  findById: jest.fn(),
  findByIdAndUpdate: jest.fn(),
  findOneAndUpdate: jest.fn(),
  findOneAndDelete: jest.fn(),
  create: jest.fn(),
  countDocuments: jest.fn(),
  deleteMany: jest.fn(),
  updateMany: jest.fn(),
  updateOne: jest.fn(),
});

// A chainable, awaitable query: supports .populate/.select/.sort/.skip/.limit and
// resolves to `result` when awaited, like a Mongoose Query.
const query = (result) => {
  const q = {
    populate: jest.fn(() => q),
    select: jest.fn(() => q),
    sort: jest.fn(() => q),
    skip: jest.fn(() => q),
    limit: jest.fn(() => q),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return q;
};

const tokenFor = (id) => jwt.sign({ id }, process.env.JWT_SECRET);

// 24-hex ids so mongoose.isValidObjectId() accepts them
const ID = {
  student: '64b000000000000000000001',
  student2: '64b000000000000000000002',
  instructor: '64b000000000000000000003',
  admin: '64b000000000000000000004',
  course: '64b0000000000000000000c1',
  lecture1: '64b0000000000000000000a1',
  lecture2: '64b0000000000000000000a2',
  foreignLecture: '64b0000000000000000000ff',
};

const user = (id, role) => ({ _id: id, role, isActive: true, name: `${role} user`, email: `${role}@x.com` });

module.exports = { modelMock, query, tokenFor, ID, user };
