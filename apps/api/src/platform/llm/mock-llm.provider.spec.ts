import { z } from 'zod';
import type { LlmMessage, LlmStreamEvent, LlmTool } from './llm.types.js';
import { MockLlmProvider } from './mock-llm.provider.js';

const LESSON_TOOL: LlmTool = {
  name: 'get_lesson_content',
  description: 'Reads a lesson',
  parameters: z.object({ lessonId: z.string().optional() }),
};

const PROGRESS_TOOL: LlmTool = {
  name: 'get_learner_progress',
  description: 'Reads progress',
  parameters: z.object({ courseId: z.string() }),
};

const question = (content: string): LlmMessage[] => [
  { role: 'system', content: 'You are a tutor.' },
  { role: 'user', content },
];

async function collect(
  events: AsyncIterable<LlmStreamEvent>,
): Promise<LlmStreamEvent[]> {
  const collected: LlmStreamEvent[] = [];
  for await (const event of events) collected.push(event);
  return collected;
}

function textOf(events: LlmStreamEvent[]): string {
  return events
    .map(event => (event.type === 'token' ? event.text : ''))
    .join('');
}

describe('MockLlmProvider.stream', () => {
  const provider = new MockLlmProvider({ tokenDelayMs: 0 });
  const signal = new AbortController().signal;

  it('streams a canned answer word by word when no tools are offered', async () => {
    const events = await collect(
      provider.stream(question('What is a closure?'), [], signal),
    );

    const tokens = events.filter(event => event.type === 'token');
    expect(tokens.length).toBeGreaterThan(5);
    expect(textOf(events)).toMatch(/^This is the mock tutor\./);
    expect(events.at(-1)).toEqual({
      type: 'done',
      finishReason: 'stop',
      usage: { inputTokens: 8, outputTokens: tokens.length },
    });
  });

  it('calls the first offered tool with no arguments on the first turn', async () => {
    const events = await collect(
      provider.stream(
        question('Explain this lesson'),
        [LESSON_TOOL, PROGRESS_TOOL],
        signal,
      ),
    );

    expect(events).toEqual([
      {
        type: 'tool_call',
        call: { id: 'mock-call-1', name: 'get_lesson_content', arguments: {} },
      },
      expect.objectContaining({ type: 'done', finishReason: 'tool_calls' }),
    ]);
  });

  it('follows a /tool directive in the question', async () => {
    const events = await collect(
      provider.stream(
        question(
          '/tool get_learner_progress {"courseId":"abc"} how am I doing?',
        ),
        [LESSON_TOOL, PROGRESS_TOOL],
        signal,
      ),
    );

    expect(events[0]).toEqual({
      type: 'tool_call',
      call: {
        id: 'mock-call-1',
        name: 'get_learner_progress',
        arguments: { courseId: 'abc' },
      },
    });
  });

  it('falls back to empty arguments when the directive JSON is invalid', async () => {
    const events = await collect(
      provider.stream(
        question('/tool get_learner_progress {not json}'),
        [PROGRESS_TOOL],
        signal,
      ),
    );

    expect(events[0]).toMatchObject({ call: { arguments: {} } });
  });

  it('answers from the tool result once it has one', async () => {
    const messages: LlmMessage[] = [
      ...question('Explain this lesson'),
      {
        role: 'assistant',
        content: '',
        toolCalls: [
          { id: 'mock-call-1', name: 'get_lesson_content', arguments: {} },
        ],
      },
      {
        role: 'tool',
        toolCallId: 'mock-call-1',
        content:
          'Closures capture variables from the scope they were created in.',
      },
    ];

    const events = await collect(
      provider.stream(messages, [LESSON_TOOL], signal),
    );

    expect(textOf(events)).toContain(
      '"Closures capture variables from the scope they were created in."',
    );
    expect(events.at(-1)).toMatchObject({ type: 'done', finishReason: 'stop' });
  });

  it('numbers tool calls after the ones already in the conversation', async () => {
    const messages: LlmMessage[] = [
      ...question('First'),
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'mock-call-1', name: 'x', arguments: {} }],
      },
      { role: 'tool', toolCallId: 'mock-call-1', content: 'result' },
      { role: 'assistant', content: 'Here is what I found.' },
      { role: 'user', content: 'And now?' },
    ];

    const [first] = await collect(
      provider.stream(messages, [LESSON_TOOL], signal),
    );

    expect(first).toMatchObject({ call: { id: 'mock-call-2' } });
  });

  it('is deterministic', async () => {
    const run = (): Promise<LlmStreamEvent[]> =>
      collect(provider.stream(question('Same question'), [], signal));

    expect(await run()).toEqual(await run());
  });

  it('stops streaming when the signal aborts', async () => {
    const slow = new MockLlmProvider({ tokenDelayMs: 5 });
    const controller = new AbortController();
    const received: LlmStreamEvent[] = [];

    const consume = async (): Promise<void> => {
      for await (const event of slow.stream(
        question('Long answer please'),
        [],
        controller.signal,
      )) {
        received.push(event);
        if (received.length === 2) controller.abort();
      }
    };

    await expect(consume()).rejects.toMatchObject({ name: 'AbortError' });
    expect(received).toHaveLength(2);
  });

  it('refuses to start with an aborted signal', async () => {
    await expect(
      collect(provider.stream(question('Hi'), [], AbortSignal.abort())),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('MockLlmProvider.generateStructured', () => {
  const provider = new MockLlmProvider({ tokenDelayMs: 0 });

  it('returns data that satisfies the requested schema', async () => {
    const schema = z.object({
      questions: z
        .array(
          z.object({
            prompt: z.string().min(10),
            options: z.array(z.string()).min(4),
            answerIndex: z.number().int().min(0),
            difficulty: z.enum(['easy', 'hard']),
          }),
        )
        .min(3),
    });

    const result = await provider.generateStructured(
      { messages: question('Make a quiz'), schema, schemaName: 'quiz' },
      new AbortController().signal,
    );

    expect(schema.safeParse(result.data).success).toBe(true);
    expect(result.usage.inputTokens).toBe(7);
  });
});
