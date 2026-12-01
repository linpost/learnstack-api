import type { Logger, MessageEvent } from '@nestjs/common';
import { catchError, EMPTY, from, map, of, type Observable } from 'rxjs';
import { LlmProviderError } from '~/platform/llm/llm-provider.error.js';
import type { TutorEvent } from './tutor-event.js';

const TOO_MANY_REQUESTS = 429;

export function toMessageEvents(
  events: AsyncIterable<TutorEvent>,
  logger: Logger,
): Observable<MessageEvent> {
  let sequence = 0;
  return from(events).pipe(
    catchError((error: unknown) => {
      if (isAbort(error)) return EMPTY;
      return of(errorEvent(error, logger));
    }),
    map(({ type, ...data }) => ({ id: String(++sequence), type, data })),
  );
}

function errorEvent(error: unknown, logger: Logger): TutorEvent {
  if (error instanceof LlmProviderError) {
    logger.warn(error.message);
    return error.status === TOO_MANY_REQUESTS
      ? {
          type: 'error',
          code: 'RATE_LIMITED',
          message: 'The tutor is busy, try again shortly',
        }
      : {
          type: 'error',
          code: 'LLM_UNAVAILABLE',
          message: 'The tutor is unavailable right now',
        };
  }
  logger.error(error);
  return { type: 'error', code: 'INTERNAL', message: 'Something went wrong' };
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}
