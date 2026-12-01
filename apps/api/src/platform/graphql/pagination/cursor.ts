import { Types } from 'mongoose';
import { BadUserInputError } from '~/platform/errors/domain-errors.js';

export interface CursorPosition {
  sortValue: Date;
  id: Types.ObjectId;
}

const OBJECT_ID = /^[0-9a-f]{24}$/;

export function encodeCursor(sortValue: Date, id: Types.ObjectId): string {
  return Buffer.from(
    JSON.stringify([sortValue.toISOString(), id.toHexString()]),
  ).toString('base64url');
}

export function decodeCursor(cursor: string): CursorPosition {
  const parsed = parseJson(Buffer.from(cursor, 'base64url').toString('utf8'));
  if (!Array.isArray(parsed) || parsed.length !== 2) throw invalidCursor();
  const [rawDate, rawId] = parsed as unknown[];
  const sortValue = typeof rawDate === 'string' ? new Date(rawDate) : undefined;
  if (!sortValue || Number.isNaN(sortValue.getTime())) throw invalidCursor();
  if (typeof rawId !== 'string' || !OBJECT_ID.test(rawId))
    throw invalidCursor();
  return { sortValue, id: new Types.ObjectId(rawId) };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw invalidCursor();
  }
}

function invalidCursor(): BadUserInputError {
  return new BadUserInputError('Invalid cursor');
}
