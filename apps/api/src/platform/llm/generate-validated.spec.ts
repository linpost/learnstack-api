import { Logger } from '@nestjs/common';
import { z } from 'zod';
import {
  LlmInvalidOutputError,
  LlmUnavailableError,
  RateLimitedError,
} from '~/platform/errors/domain-errors.js';
import { generateValidated } from './generate-validated.js';
import { LlmProvider } from './llm-provider.js';
import { LlmProviderError } from './llm-provider.error.js';
import type {
  LlmMessage,
  LlmStreamEvent,
  StructuredRequest,
  StructuredResult,
} from './llm.types.js';
import { MockLlmProvider } from './mock-llm.provider.js';

class ScriptedProvider extends LlmProvider {
  readonly name = 'scripted';
  readonly model = 'scripted-1';
  readonly requests: StructuredRequest[] = [];

  constructor(private readonly replies: unknown[]) {
    super();
  }

  stream(): AsyncIterable<LlmStreamEvent> {
    throw new Error('not used');
  }

  generateStructured(request: StructuredRequest): Promise<StructuredResult> {
    this.requests.push(request);
    const reply = this.replies[this.requests.length - 1];
    if (reply instanceof Error) return Promise.reject(reply);
    return Promise.resolve({
      data: reply,
      usage: { inputTokens: 10, outputTokens: 4 },
    });
  }
}

const Answer = z.object({ answer: z.string().min(1), score: z.int().min(0) });
const messages: LlmMessage[] = [{ role: 'user', content: 'Answer please' }];
const signal = new AbortController().signal;

function generate(llm: LlmProvider): ReturnType<typeof generateValidated> {
  return generateValidated(
    llm,
    { messages, schema: Answer, schemaName: 'answer' },
    signal,
  );
}

describe('generateValidated', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns valid output from the first call', async () => {
    const llm = new ScriptedProvider([{ answer: 'yes', score: 2 }]);

    const result = await generate(llm);

    expect(result).toEqual({
      data: { answer: 'yes', score: 2 },
      usage: { inputTokens: 10, outputTokens: 4 },
    });
    expect(llm.requests).toHaveLength(1);
  });

  it('retries once with the validation errors and totals usage', async () => {
    const llm = new ScriptedProvider([
      { answer: '', score: 2 },
      { answer: 'yes', score: 2 },
    ]);

    const result = await generate(llm);

    expect(result).toEqual({
      data: { answer: 'yes', score: 2 },
      usage: { inputTokens: 20, outputTokens: 8 },
    });
    const [, assistant, feedback] = llm.requests[1]?.messages ?? [];
    expect(assistant).toEqual({
      role: 'assistant',
      content: '{"answer":"","score":2}',
    });
    expect(feedback?.role).toBe('user');
    expect(feedback?.content).toContain('answer');
    expect(llm.requests[1]?.schema).toBe(Answer);
  });

  it('sends unparseable text back as it came', async () => {
    const llm = new ScriptedProvider([
      'Sure! Here is the JSON',
      { answer: 'yes', score: 0 },
    ]);

    await generate(llm);

    expect(llm.requests[1]?.messages[1]).toEqual({
      role: 'assistant',
      content: 'Sure! Here is the JSON',
    });
  });

  it('fails with LLM_INVALID_OUTPUT after two invalid replies', async () => {
    const llm = new ScriptedProvider([{ score: -1 }, { answer: 'yes' }]);

    const failure = generate(llm);

    await expect(failure).rejects.toBeInstanceOf(LlmInvalidOutputError);
    await expect(failure).rejects.toMatchObject({ code: 'LLM_INVALID_OUTPUT' });
    expect(llm.requests).toHaveLength(2);
  });

  it.each([
    [new LlmProviderError('scripted', 429, 'slow down'), RateLimitedError],
    [new LlmProviderError('scripted', 503, 'down'), LlmUnavailableError],
    [new DOMException('timed out', 'TimeoutError'), LlmUnavailableError],
  ])('maps a provider failure (%s) to a domain error', async (error, type) => {
    const failure = generate(new ScriptedProvider([error]));

    await expect(failure).rejects.toBeInstanceOf(type);
  });

  it('lets unexpected errors through', async () => {
    const failure = generate(new ScriptedProvider([new Error('bug')]));

    await expect(failure).rejects.toThrow('bug');
  });

  it('accepts what the mock provider generates for a quiz-shaped schema', async () => {
    const Quiz = z.object({
      questions: z
        .array(
          z.object({
            prompt: z.string().min(1).max(500),
            options: z.array(z.string().min(1).max(200)).length(4),
            answerIndex: z.int().min(0).max(3),
            explanation: z.string().min(1).max(500),
          }),
        )
        .min(3)
        .max(5),
    });
    const mock = new MockLlmProvider({ tokenDelayMs: 0 });
    const calls = vi.spyOn(mock, 'generateStructured');

    const result = await generateValidated(
      mock,
      { messages, schema: Quiz, schemaName: 'quiz' },
      signal,
    );

    expect(result.data.questions).toHaveLength(3);
    expect(calls).toHaveBeenCalledTimes(1);
  });
});
