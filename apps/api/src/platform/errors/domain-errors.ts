import { IntrinsicException } from '@nestjs/common';

export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'BAD_USER_INPUT'
  | 'RATE_LIMITED'
  | 'LLM_UNAVAILABLE'
  | 'LLM_INVALID_OUTPUT';

export abstract class DomainError extends IntrinsicException {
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

export class RateLimitedError extends DomainError {
  override readonly code = 'RATE_LIMITED';
}

export class LlmUnavailableError extends DomainError {
  override readonly code = 'LLM_UNAVAILABLE';
}

export class LlmInvalidOutputError extends DomainError {
  override readonly code = 'LLM_INVALID_OUTPUT';
}
