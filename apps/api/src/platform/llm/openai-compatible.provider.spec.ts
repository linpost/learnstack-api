import { z } from 'zod';
import { LlmProviderError } from './llm-provider.error.js';
import type { LlmMessage, LlmStreamEvent, LlmTool } from './llm.types.js';
import { OpenAiCompatibleProvider } from './openai-compatible.provider.js';

const BASE_URL = 'http://llm.test/v1/';
const API_KEY = 'secret-key-123';

const LESSON_TOOL: LlmTool = {
  name: 'get_lesson_content',
  description: 'Reads a lesson',
  parameters: z.object({ lessonId: z.string() }),
};

const QUESTION: LlmMessage[] = [
  { role: 'system', content: 'You are a tutor.' },
  { role: 'user', content: 'What is a closure?' },
];

interface Recorded {
  url: string;
  init: RequestInit;
  body: Record<string, unknown>;
}

function sse(chunks: object[], { done = true } = {}): string {
  const lines = chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`);
  return lines.join('') + (done ? 'data: [DONE]\n\n' : '');
}

function streamOf(text: string, pieceSize: number): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(offset, offset + pieceSize));
      offset += pieceSize;
    },
  });
}

function fakeFetch(respond: () => Response): {
  fetch: typeof fetch;
  calls: Recorded[];
} {
  const calls: Recorded[] = [];
  const fake = (
    url: string,
    init: RequestInit & { body: string },
  ): Promise<Response> => {
    calls.push({
      url,
      init,
      body: JSON.parse(init.body) as Record<string, unknown>,
    });
    return Promise.resolve(respond());
  };
  return { fetch: fake as unknown as typeof fetch, calls };
}

function providerWith(
  respond: () => Response,
  apiKey?: string,
): { provider: OpenAiCompatibleProvider; calls: Recorded[] } {
  const { fetch, calls } = fakeFetch(respond);
  const provider = new OpenAiCompatibleProvider({
    name: 'test-llm',
    baseUrl: BASE_URL,
    model: 'test-model',
    apiKey,
    fetch,
  });
  return { provider, calls };
}

async function collect(
  events: AsyncIterable<LlmStreamEvent>,
): Promise<LlmStreamEvent[]> {
  const collected: LlmStreamEvent[] = [];
  for await (const event of events) collected.push(event);
  return collected;
}

const signal = new AbortController().signal;

describe('OpenAiCompatibleProvider.stream', () => {
  it('streams text deltas, then usage and the finish reason', async () => {
    const body = sse([
      { choices: [{ delta: { role: 'assistant', content: '' } }] },
      { choices: [{ delta: { content: 'A closure ' } }] },
      { choices: [{ delta: { content: 'keeps its scope.' } }] },
      { choices: [{ delta: {}, finish_reason: 'stop' }] },
      { choices: [], usage: { prompt_tokens: 12, completion_tokens: 5 } },
    ]);
    const { provider } = providerWith(() => new Response(streamOf(body, 7)));

    const events = await collect(provider.stream(QUESTION, [], signal));

    expect(events).toEqual([
      { type: 'token', text: 'A closure ' },
      { type: 'token', text: 'keeps its scope.' },
      {
        type: 'done',
        usage: { inputTokens: 12, outputTokens: 5 },
        finishReason: 'stop',
      },
    ]);
  });

  it('sends the model, the messages and a streaming request to /chat/completions', async () => {
    const { provider, calls } = providerWith(
      () => new Response(streamOf(sse([]), 64)),
      API_KEY,
    );

    await collect(provider.stream(QUESTION, [LESSON_TOOL], signal));

    const [call] = calls;
    expect(call?.url).toBe('http://llm.test/v1/chat/completions');
    expect(call?.init.headers).toMatchObject({
      authorization: `Bearer ${API_KEY}`,
    });
    expect(call?.init.signal).toBe(signal);
    expect(call?.body).toEqual({
      model: 'test-model',
      messages: [
        { role: 'system', content: 'You are a tutor.' },
        { role: 'user', content: 'What is a closure?' },
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'get_lesson_content',
            description: 'Reads a lesson',
            parameters: {
              type: 'object',
              properties: { lessonId: { type: 'string' } },
              required: ['lessonId'],
              additionalProperties: false,
            },
          },
        },
      ],
      stream: true,
      stream_options: { include_usage: true },
    });
  });

  it('sends no Authorization header and no tools when there are none', async () => {
    const { provider, calls } = providerWith(
      () => new Response(streamOf(sse([]), 64)),
    );

    await collect(provider.stream(QUESTION, [], signal));

    expect(calls[0]?.init.headers).not.toHaveProperty('authorization');
    expect(calls[0]?.body).not.toHaveProperty('tools');
  });

  it('assembles a tool call streamed in fragments', async () => {
    const body = sse([
      {
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: 'call_abc',
                  type: 'function',
                  function: { name: 'get_lesson_content', arguments: '' },
                },
              ],
            },
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              tool_calls: [{ index: 0, function: { arguments: '{"lesson' } }],
            },
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              tool_calls: [{ index: 0, function: { arguments: 'Id":"l1"}' } }],
            },
          },
        ],
      },
      { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
    ]);
    const { provider } = providerWith(() => new Response(streamOf(body, 5)));

    const events = await collect(
      provider.stream(QUESTION, [LESSON_TOOL], signal),
    );

    expect(events).toEqual([
      {
        type: 'tool_call',
        call: {
          id: 'call_abc',
          name: 'get_lesson_content',
          arguments: { lessonId: 'l1' },
        },
      },
      {
        type: 'done',
        usage: { inputTokens: 0, outputTokens: 0 },
        finishReason: 'tool_calls',
      },
    ]);
  });

  it('accepts a whole tool call in one chunk, even with finish_reason stop', async () => {
    const body = sse([
      {
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: 'call_1',
                  function: {
                    name: 'get_lesson_content',
                    arguments: '{"lessonId":"l2"}',
                  },
                },
              ],
            },
            finish_reason: 'stop',
          },
        ],
      },
    ]);
    const { provider } = providerWith(() => new Response(streamOf(body, 64)));

    const events = await collect(
      provider.stream(QUESTION, [LESSON_TOOL], signal),
    );

    expect(events[0]).toMatchObject({
      call: { id: 'call_1', arguments: { lessonId: 'l2' } },
    });
    expect(events[1]).toMatchObject({ finishReason: 'tool_calls' });
  });

  it('keeps parallel tool calls apart and in index order', async () => {
    const body = sse([
      {
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 1,
                  id: 'b',
                  function: { name: 'second', arguments: '{}' },
                },
                {
                  index: 0,
                  id: 'a',
                  function: { name: 'first', arguments: '{}' },
                },
              ],
            },
          },
        ],
      },
    ]);
    const { provider } = providerWith(() => new Response(streamOf(body, 64)));

    const events = await collect(
      provider.stream(QUESTION, [LESSON_TOOL], signal),
    );

    expect(
      events.flatMap(event =>
        event.type === 'tool_call' ? [event.call.name] : [],
      ),
    ).toEqual(['first', 'second']);
  });

  it('passes malformed tool arguments through as text for the caller to reject', async () => {
    const body = sse([
      {
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: 'x',
                  function: { name: 'get_lesson_content', arguments: '{oops' },
                },
              ],
            },
          },
        ],
      },
    ]);
    const { provider } = providerWith(() => new Response(streamOf(body, 64)));

    const [first] = await collect(
      provider.stream(QUESTION, [LESSON_TOOL], signal),
    );

    expect(first).toMatchObject({ call: { arguments: '{oops' } });
  });

  it('decodes multi-byte characters split across network reads', async () => {
    const body = sse([{ choices: [{ delta: { content: 'café ☕ naïve' } }] }]);
    const { provider } = providerWith(() => new Response(streamOf(body, 1)));

    const events = await collect(provider.stream(QUESTION, [], signal));

    expect(events[0]).toEqual({ type: 'token', text: 'café ☕ naïve' });
  });

  it('ends cleanly when the stream closes without [DONE]', async () => {
    const body = sse([{ choices: [{ delta: { content: 'Hi' } }] }], {
      done: false,
    });
    const { provider } = providerWith(() => new Response(streamOf(body, 64)));

    const events = await collect(provider.stream(QUESTION, [], signal));

    expect(events.map(event => event.type)).toEqual(['token', 'done']);
  });

  it('turns an HTTP error into an LlmProviderError without leaking the key', async () => {
    const { provider } = providerWith(
      () => new Response('{"error":"rate limited"}', { status: 429 }),
      API_KEY,
    );

    const error: unknown = await collect(
      provider.stream(QUESTION, [], signal),
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(LlmProviderError);
    expect(error).toMatchObject({ status: 429, provider: 'test-llm' });
    expect(String(error)).toContain('rate limited');
    expect(String(error)).not.toContain(API_KEY);
  });

  it('stops reading when the signal aborts mid-stream', async () => {
    const controller = new AbortController();
    const body = new ReadableStream<Uint8Array>({
      start(stream) {
        stream.enqueue(
          new TextEncoder().encode(
            sse([{ choices: [{ delta: { content: 'first' } }] }], {
              done: false,
            }),
          ),
        );
        controller.signal.addEventListener('abort', () =>
          stream.error(controller.signal.reason),
        );
      },
    });
    const { provider } = providerWith(() => new Response(body));
    const received: LlmStreamEvent[] = [];

    const consume = async (): Promise<void> => {
      for await (const event of provider.stream(
        QUESTION,
        [],
        controller.signal,
      )) {
        received.push(event);
        controller.abort();
      }
    };

    await expect(consume()).rejects.toMatchObject({ name: 'AbortError' });
    expect(received).toEqual([{ type: 'token', text: 'first' }]);
  });
});

describe('OpenAiCompatibleProvider wire format', () => {
  it('replays assistant tool calls and tool results in OpenAI form', async () => {
    const { provider, calls } = providerWith(
      () => new Response(streamOf(sse([]), 64)),
    );
    const conversation: LlmMessage[] = [
      ...QUESTION,
      {
        role: 'assistant',
        content: '',
        toolCalls: [
          {
            id: 'call_1',
            name: 'get_lesson_content',
            arguments: { lessonId: 'l1' },
          },
        ],
      },
      { role: 'tool', toolCallId: 'call_1', content: 'Lesson body' },
    ];

    await collect(provider.stream(conversation, [LESSON_TOOL], signal));

    expect(calls[0]?.body.messages).toEqual([
      { role: 'system', content: 'You are a tutor.' },
      { role: 'user', content: 'What is a closure?' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'call_1',
            type: 'function',
            function: {
              name: 'get_lesson_content',
              arguments: '{"lessonId":"l1"}',
            },
          },
        ],
      },
      { role: 'tool', tool_call_id: 'call_1', content: 'Lesson body' },
    ]);
  });
});

describe('OpenAiCompatibleProvider.generateStructured', () => {
  const schema = z.object({ title: z.string() });

  function completion(content: string): Response {
    return Response.json({
      choices: [{ message: { role: 'assistant', content } }],
      usage: { prompt_tokens: 20, completion_tokens: 4 },
    });
  }

  it('asks for a JSON schema response and returns the parsed data', async () => {
    const { provider, calls } = providerWith(() =>
      completion('{"title":"Closures"}'),
    );

    const result = await provider.generateStructured(
      { messages: QUESTION, schema, schemaName: 'lesson_title' },
      signal,
    );

    expect(result).toEqual({
      data: { title: 'Closures' },
      usage: { inputTokens: 20, outputTokens: 4 },
    });
    expect(calls[0]?.body).toMatchObject({
      model: 'test-model',
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'lesson_title',
          schema: {
            type: 'object',
            properties: { title: { type: 'string' } },
          },
        },
      },
    });
    expect(calls[0]?.body).not.toHaveProperty('stream');
  });

  it('returns output that is not JSON as raw text, leaving rejection to the caller', async () => {
    const { provider } = providerWith(() =>
      completion('Sure! Here is a title.'),
    );

    const result = await provider.generateStructured(
      { messages: QUESTION, schema, schemaName: 'lesson_title' },
      signal,
    );

    expect(result.data).toBe('Sure! Here is a title.');
  });
});
