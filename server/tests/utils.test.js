const { clean } = require('../middleware/sanitize');
const { pick, str, num, clampInt, countLectures, isOwnerOrAdmin } = require('../utils/access');

describe('sanitize.clean', () => {
  test('removes $operators and dotted keys at any depth', () => {
    expect(clean({ a: 1, $ne: 2, 'b.c': 3, nested: { $gt: 1, ok: [{ $where: 'x', fine: 1 }] } })).toEqual({
      a: 1,
      nested: { ok: [{ fine: 1 }] },
    });
  });
  test('leaves primitives, arrays and dates alone', () => {
    const d = new Date();
    expect(clean([1, 'a', d])).toEqual([1, 'a', d]);
  });
});

describe('access helpers', () => {
  test('pick copies only listed keys that were sent', () => {
    expect(pick({ a: 1, b: 2, c: undefined }, ['a', 'c', 'd'])).toEqual({ a: 1 });
    expect(pick(null, ['a'])).toEqual({});
  });
  test('str rejects non-strings and blanks', () => {
    expect(str('  hi ')).toBe('hi');
    expect(str({ $ne: 1 })).toBeUndefined();
    expect(str(['a'])).toBeUndefined();
    expect(str('   ')).toBeUndefined();
  });
  test('num rejects NaN-ish input', () => {
    expect(num('12')).toBe(12);
    expect(num('abc')).toBeUndefined();
    expect(num('')).toBeUndefined();
  });
  test('clampInt bounds and falls back', () => {
    expect(clampInt('999', 12, 1, 50)).toBe(50);
    expect(clampInt('-4', 12, 1, 50)).toBe(1);
    expect(clampInt('zzz', 12, 1, 50)).toBe(12);
  });
  test('countLectures tolerates bad input', () => {
    expect(countLectures([{ lectures: [1, 2] }, { lectures: [3] }])).toBe(3);
    expect(countLectures(undefined)).toBe(0);
    expect(countLectures([{}])).toBe(0);
  });
  test('isOwnerOrAdmin handles populated and unpopulated instructors', () => {
    const owner = { _id: 'u1', role: 'instructor' };
    expect(isOwnerOrAdmin({ instructor: 'u1' }, owner)).toBe(true);
    expect(isOwnerOrAdmin({ instructor: { _id: 'u1' } }, owner)).toBe(true);
    expect(isOwnerOrAdmin({ instructor: 'u2' }, owner)).toBe(false);
    expect(isOwnerOrAdmin({ instructor: 'u2' }, { _id: 'a', role: 'admin' })).toBe(true);
    expect(isOwnerOrAdmin({ instructor: 'u1' }, null)).toBe(false);
  });
});
