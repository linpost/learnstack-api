import type { ArgumentsHost } from '@nestjs/common';
import { DomainErrorFilter } from './domain-error.filter.js';
import {
  BadUserInputError,
  ForbiddenError,
  LlmInvalidOutputError,
  LlmUnavailableError,
  NotFoundError,
  RateLimitedError,
  UnauthenticatedError,
  type DomainError,
} from './domain-errors.js';

function httpHost(): {
  host: ArgumentsHost;
  status: ReturnType<typeof vi.fn>;
  json: ReturnType<typeof vi.fn>;
} {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const host = {
    getType: () => 'http',
    switchToHttp: () => ({ getResponse: () => ({ status }) }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('DomainErrorFilter', () => {
  const filter = new DomainErrorFilter();

  it.each<[DomainError, number]>([
    [new NotFoundError('Lesson not found'), 404],
    [new BadUserInputError('Bad'), 400],
    [new ForbiddenError('No'), 403],
    [new UnauthenticatedError('Who?'), 401],
    [new RateLimitedError('Slow down'), 429],
    [new LlmUnavailableError('Model down'), 503],
    [new LlmInvalidOutputError('Bad output'), 502],
  ])('answers %s over HTTP with status %i', (error, expected) => {
    const { host, status, json } = httpHost();

    filter.catch(error, host);

    expect(status).toHaveBeenCalledWith(expected);
    expect(json).toHaveBeenCalledWith({
      statusCode: expected,
      code: error.code,
      message: error.message,
    });
  });

  it('hands GraphQL errors back untouched for formatError', () => {
    const error = new NotFoundError('Lesson not found');
    const host = { getType: () => 'graphql' } as unknown as ArgumentsHost;

    expect(filter.catch(error, host)).toBe(error);
  });
});
