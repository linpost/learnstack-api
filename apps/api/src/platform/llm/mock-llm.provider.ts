import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { LlmProvider } from './llm-provider.js';
import type {
  LlmMessage,
  LlmStreamEvent,
  LlmTool,
  LlmToolCall,
  StructuredRequest,
  StructuredResult,
  TokenUsage,
} from './llm.types.js';
import { sampleFromSchema } from './sample-from-schema.js';

const NO_TOOLS_ANSWER =
  'This is the mock tutor. Set LLM_PROVIDER to a real provider for real answers.';
const TOOL_DIRECTIVE = /\/tool\s+(\w+)\s*(\{.*\})?/s;
const EXCERPT_WORDS = 12;

export interface MockLlmOptions {
  tokenDelayMs: number;
}

export class MockLlmProvider extends LlmProvider {
  readonly name = 'mock';
  readonly model = 'mock-1';

  constructor(private readonly options: MockLlmOptions) {
    super();
  }

  async *stream(
    messages: LlmMessage[],
    tools: LlmTool[],
    signal: AbortSignal,
  ): AsyncIterable<LlmStreamEvent> {
    signal.throwIfAborted();
    const last = messages.at(-1);
    if (last?.role === 'tool') {
      yield* this.answer(answerFrom(last.content), messages, signal);
    } else if (tools.length > 0) {
      const call = toolCallFor(messages, tools);
      yield { type: 'tool_call', call };
      yield {
        type: 'done',
        usage: usageOf(messages, JSON.stringify(call.arguments)),
        finishReason: 'tool_calls',
      };
    } else {
      yield* this.answer(NO_TOOLS_ANSWER, messages, signal);
    }
  }

  generateStructured(
    request: StructuredRequest,
    signal: AbortSignal,
  ): Promise<StructuredResult> {
    signal.throwIfAborted();
    const data = sampleFromSchema(z.toJSONSchema(request.schema));
    return Promise.resolve({
      data,
      usage: usageOf(request.messages, JSON.stringify(data)),
    });
  }

  private async *answer(
    text: string,
    messages: LlmMessage[],
    signal: AbortSignal,
  ): AsyncIterable<LlmStreamEvent> {
    const words = text.split(' ');
    for (const [index, word] of words.entries()) {
      if (this.options.tokenDelayMs > 0) {
        await sleep(this.options.tokenDelayMs, undefined, { signal });
      }
      signal.throwIfAborted();
      yield { type: 'token', text: index === 0 ? word : ` ${word}` };
    }
    yield {
      type: 'done',
      usage: usageOf(messages, text),
      finishReason: 'stop',
    };
  }
}

function toolCallFor(messages: LlmMessage[], tools: LlmTool[]): LlmToolCall {
  const id = `mock-call-${countToolCalls(messages) + 1}`;
  const lastUser = messages.findLast(message => message.role === 'user');
  const directive = TOOL_DIRECTIVE.exec(lastUser?.content ?? '');
  if (directive?.[1]) {
    return { id, name: directive[1], arguments: parseArguments(directive[2]) };
  }
  const [first] = tools;
  return { id, name: first?.name ?? 'unknown', arguments: {} };
}

function parseArguments(raw: string | undefined): unknown {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function countToolCalls(messages: LlmMessage[]): number {
  return messages.reduce(
    (count, message) =>
      count +
      (message.role === 'assistant' ? (message.toolCalls?.length ?? 0) : 0),
    0,
  );
}

function answerFrom(toolResult: string): string {
  const excerpt = toolResult.split(/\s+/).slice(0, EXCERPT_WORDS).join(' ');
  return `Here is what I found: "${excerpt}". Ask me to explain any part of it.`;
}

function usageOf(messages: LlmMessage[], output: string): TokenUsage {
  return {
    inputTokens: messages.reduce(
      (count, message) => count + wordCount(message.content),
      0,
    ),
    outputTokens: wordCount(output),
  };
}

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}
