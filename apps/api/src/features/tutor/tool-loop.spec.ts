import { z } from 'zod';
import { LlmProvider } from '~/platform/llm/llm-provider.js';
import type {
  LlmMessage,
  LlmStreamEvent,
  LlmTool,
  LlmToolCall,
  StructuredResult,
} from '~/platform/llm/llm.types.js';
import {
  MAX_MODEL_CALLS,
  runToolLoop,
  type ToolLoopResult,
} from './tool-loop.js';
import type { ToolOutcome, ToolRunner } from './tools/toolbox.js';
import type { TutorEvent } from './tutor-event.js';

type Turn = LlmStreamEvent[];

class ScriptedLlm extends LlmProvider {
  readonly name = 'scripted';
  readonly model = 'scripted-1';
  readonly calls: Array<{ messages: LlmMessage[]; tools: LlmTool[] }> = [];

  constructor(private readonly turns: Turn[]) {
    super();
  }

  async *stream(
    messages: LlmMessage[],
    tools: LlmTool[],
  ): AsyncIterable<LlmStreamEvent> {
    this.calls.push({ messages, tools });
    const turn = this.turns[this.calls.length - 1] ?? [];
    for (const event of turn) yield await Promise.resolve(event);
  }

  generateStructured(): Promise<StructuredResult> {
    throw new Error('not used');
  }
}

const lessonTool: LlmTool = {
  name: 'get_lesson_content',
  description: 'Read a lesson',
  parameters: z.object({}),
};

function runner(outcome: ToolOutcome): ToolRunner & { ran: LlmToolCall[] } {
  const ran: LlmToolCall[] = [];
  return {
    ran,
    definitions: [lessonTool],
    run: call => {
      ran.push(call);
      return Promise.resolve(outcome);
    },
  };
}

const call = (id: string): LlmToolCall => ({
  id,
  name: 'get_lesson_content',
  arguments: {},
});

const toolTurn = (id: string): Turn => [
  { type: 'tool_call', call: call(id) },
  {
    type: 'done',
    usage: { inputTokens: 10, outputTokens: 1 },
    finishReason: 'tool_calls',
  },
];

const answerTurn = (...words: string[]): Turn => [
  ...words.map(text => ({ type: 'token' as const, text })),
  {
    type: 'done',
    usage: { inputTokens: 20, outputTokens: words.length },
    finishReason: 'stop',
  },
];

async function run(
  llm: LlmProvider,
  tools: ToolRunner,
): Promise<{ events: TutorEvent[]; result: ToolLoopResult }> {
  const messages: LlmMessage[] = [
    { role: 'system', content: 'You are a tutor' },
    { role: 'user', content: 'Explain closures' },
  ];
  const loop = runToolLoop(llm, tools, messages, new AbortController().signal);
  const events: TutorEvent[] = [];
  for (;;) {
    const next = await loop.next();
    if (next.done) return { events, result: next.value };
    events.push(next.value);
  }
}

describe('runToolLoop', () => {
  it('answers directly when the model calls no tool', async () => {
    const llm = new ScriptedLlm([answerTurn('Hi', ' there')]);

    const { events, result } = await run(
      llm,
      runner({ ok: true, content: '{}' }),
    );

    expect(events.map(event => event.type)).toEqual(['token', 'token']);
    expect(result).toEqual({
      answer: 'Hi there',
      toolCalls: [],
      usage: { inputTokens: 20, outputTokens: 2 },
    });
    expect(llm.calls).toHaveLength(1);
  });

  it('runs a requested tool, feeds the result back and streams the answer', async () => {
    const llm = new ScriptedLlm([
      toolTurn('call-1'),
      answerTurn('A', ' closure'),
    ]);
    const tools = runner({ ok: true, content: '{"title":"Closures"}' });

    const { events, result } = await run(llm, tools);

    expect(events).toEqual([
      { type: 'tool_call', ...call('call-1') },
      {
        type: 'tool_result',
        id: 'call-1',
        name: 'get_lesson_content',
        ok: true,
      },
      { type: 'token', text: 'A' },
      { type: 'token', text: ' closure' },
    ]);
    expect(result).toEqual({
      answer: 'A closure',
      toolCalls: [{ name: 'get_lesson_content', arguments: {}, ok: true }],
      usage: { inputTokens: 30, outputTokens: 3 },
    });
    expect(tools.ran).toEqual([call('call-1')]);
    expect(llm.calls[1]?.messages.slice(-2)).toEqual([
      { role: 'assistant', content: '', toolCalls: [call('call-1')] },
      { role: 'tool', toolCallId: 'call-1', content: '{"title":"Closures"}' },
    ]);
  });

  it('reports a failed tool and still lets the model answer', async () => {
    const content = '{"error":"NOT_FOUND","message":"Lesson not found"}';
    const llm = new ScriptedLlm([toolTurn('call-1'), answerTurn('Sorry')]);

    const { events, result } = await run(
      llm,
      runner({ ok: false, error: 'NOT_FOUND', content }),
    );

    expect(events[1]).toEqual({
      type: 'tool_result',
      id: 'call-1',
      name: 'get_lesson_content',
      ok: false,
      error: 'NOT_FOUND',
    });
    expect(llm.calls[1]?.messages.at(-1)).toEqual({
      role: 'tool',
      toolCallId: 'call-1',
      content,
    });
    expect(result.toolCalls).toEqual([
      {
        name: 'get_lesson_content',
        arguments: {},
        ok: false,
        error: 'NOT_FOUND',
      },
    ]);
    expect(result.answer).toBe('Sorry');
  });

  it(`stops after ${MAX_MODEL_CALLS} model calls and offers no tools to the last one`, async () => {
    const llm = new ScriptedLlm([
      toolTurn('call-1'),
      toolTurn('call-2'),
      toolTurn('call-3'),
      toolTurn('call-4'),
    ]);
    const tools = runner({ ok: true, content: '{}' });

    const { events } = await run(llm, tools);

    expect(llm.calls.map(({ tools: offered }) => offered.length)).toEqual([
      1, 1, 0,
    ]);
    expect(tools.ran.map(({ id }) => id)).toEqual(['call-1', 'call-2']);
    expect(events.map(event => event.type)).toEqual([
      'tool_call',
      'tool_result',
      'tool_call',
      'tool_result',
    ]);
  });

  it('totals token usage and answer text over every model call', async () => {
    const llm = new ScriptedLlm([
      [{ type: 'token', text: 'Let me check. ' }, ...toolTurn('call-1')],
      toolTurn('call-2'),
      answerTurn('Done'),
    ]);

    const { result } = await run(llm, runner({ ok: true, content: '{}' }));

    expect(result.usage).toEqual({ inputTokens: 40, outputTokens: 3 });
    expect(result.answer).toBe('Let me check. Done');
  });
});
