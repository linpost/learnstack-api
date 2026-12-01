import { Logger, type MessageEvent } from '@nestjs/common';
import { lastValueFrom, toArray } from 'rxjs';
import { LlmProviderError } from '~/platform/llm/llm-provider.error.js';
import type { TutorEvent } from './tutor-event.js';
import { toMessageEvents } from './tutor-events.js';

async function* events(
  items: TutorEvent[],
  failure?: Error,
): AsyncIterable<TutorEvent> {
  for (const item of items) yield await Promise.resolve(item);
  if (failure) throw failure;
}

function collect(source: AsyncIterable<TutorEvent>): Promise<MessageEvent[]> {
  const logger = new Logger('test');
  vi.spyOn(logger, 'error').mockImplementation(() => undefined);
  vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
  return lastValueFrom(toMessageEvents(source, logger).pipe(toArray()));
}

describe('toMessageEvents', () => {
  it('numbers events and moves the type out of the payload', async () => {
    const result = await collect(
      events([
        { type: 'token', text: 'Hi' },
        {
          type: 'done',
          usage: { inputTokens: 1, outputTokens: 1 },
          sessionId: 'session-1',
        },
      ]),
    );

    expect(result).toEqual([
      { id: '1', type: 'token', data: { text: 'Hi' } },
      {
        id: '2',
        type: 'done',
        data: {
          sessionId: 'session-1',
          usage: { inputTokens: 1, outputTokens: 1 },
        },
      },
    ]);
  });

  it('ends with an error event after a provider failure', async () => {
    const result = await collect(
      events(
        [{ type: 'token', text: 'Hi' }],
        new LlmProviderError('llm', 500, 'boom'),
      ),
    );

    expect(result.at(-1)).toEqual({
      id: '2',
      type: 'error',
      data: { code: 'LLM_UNAVAILABLE', message: expect.any(String) },
    });
  });

  it('hides unexpected errors behind INTERNAL', async () => {
    const result = await collect(events([], new Error('secret detail')));

    expect(result).toEqual([
      {
        id: '1',
        type: 'error',
        data: { code: 'INTERNAL', message: 'Something went wrong' },
      },
    ]);
  });

  it('just completes when the stream was aborted', async () => {
    const abort = new DOMException('aborted', 'AbortError');

    const result = await collect(
      events([{ type: 'token', text: 'Hi' }], abort),
    );

    expect(result.map(event => event.type)).toEqual(['token']);
  });
});
