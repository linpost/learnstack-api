import { Types } from 'mongoose';
import { BadUserInputError } from '~/platform/errors/domain-errors.js';
import { decodeCursor, encodeCursor } from './cursor.js';

const toCursor = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

describe('cursor', () => {
  it('decodes what it encodes', () => {
    const sortValue = new Date('2026-11-30T12:34:56.789Z');
    const id = new Types.ObjectId();

    const decoded = decodeCursor(encodeCursor(sortValue, id));

    expect(decoded.sortValue.toISOString()).toBe(sortValue.toISOString());
    expect(decoded.id.equals(id)).toBe(true);
  });

  it('produces a URL-safe string', () => {
    const cursor = encodeCursor(new Date(), new Types.ObjectId());

    expect(cursor).toMatch(/^[\w-]+$/);
  });

  it.each([
    ['not base64 JSON', 'not a cursor'],
    ['an empty string', ''],
    ['a JSON object', toCursor({ sortValue: '2026-01-01', id: 'x' })],
    ['too few parts', toCursor(['2026-11-30T00:00:00.000Z'])],
    [
      'too many parts',
      toCursor(['2026-11-30T00:00:00.000Z', 'a'.repeat(24), 'extra']),
    ],
    ['an invalid date', toCursor(['yesterday', 'a'.repeat(24)])],
    ['a numeric date', toCursor([0, 'a'.repeat(24)])],
    ['an invalid id', toCursor(['2026-11-30T00:00:00.000Z', 'not-an-id'])],
    ['an uppercase id', toCursor(['2026-11-30T00:00:00.000Z', 'A'.repeat(24)])],
  ])('rejects %s as bad user input', (_label, cursor) => {
    expect(() => decodeCursor(cursor)).toThrow(BadUserInputError);
  });
});
