export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'BAD_USER_INPUT'
  | 'RATE_LIMITED';

export abstract class DomainError extends Error {
  abstract readonly code: ErrorCode;
}

export class BadUserInputError extends DomainError {
  override readonly code = 'BAD_USER_INPUT';
}

export class UnauthenticatedError extends DomainError {
  override readonly code = 'UNAUTHENTICATED';
}

export class ForbiddenError extends DomainError {
  override readonly code = 'FORBIDDEN';
}

export class NotFoundError extends DomainError {
  override readonly code = 'NOT_FOUND';
}
