import type { LlmProvider } from '~/platform/llm/llm-provider.js';
import type {
  LlmMessage,
  LlmTool,
  LlmToolCall,
  TokenUsage,
} from '~/platform/llm/llm.types.js';
import type { ToolOutcome, ToolRunner } from './tools/toolbox.js';
import type { TutorEvent } from './tutor-event.js';

export const MAX_MODEL_CALLS = 3;

interface ModelTurn {
  text: string;
  toolCalls: LlmToolCall[];
  usage: TokenUsage;
}

export async function* runToolLoop(
  llm: LlmProvider,
  tools: ToolRunner,
  messages: readonly LlmMessage[],
  signal: AbortSignal,
): AsyncGenerator<TutorEvent> {
  const history = [...messages];
  const usage = noUsage();
  for (let call = 1; call <= MAX_MODEL_CALLS; call += 1) {
    const offered = call < MAX_MODEL_CALLS ? tools.definitions : [];
    const turn = yield* modelTurn(llm, history, offered, signal);
    addUsage(usage, turn.usage);
    if (turn.toolCalls.length === 0) break;
    history.push({
      role: 'assistant',
      content: turn.text,
      toolCalls: turn.toolCalls,
    });
    for (const toolCall of turn.toolCalls) {
      const outcome = await tools.run(toolCall);
      yield toolResult(toolCall, outcome);
      history.push({
        role: 'tool',
        toolCallId: toolCall.id,
        content: outcome.content,
      });
    }
  }
  yield { type: 'done', usage };
}

async function* modelTurn(
  llm: LlmProvider,
  messages: LlmMessage[],
  tools: LlmTool[],
  signal: AbortSignal,
): AsyncGenerator<TutorEvent, ModelTurn> {
  const turn: ModelTurn = { text: '', toolCalls: [], usage: noUsage() };
  for await (const event of llm.stream([...messages], tools, signal)) {
    if (event.type === 'token') {
      turn.text += event.text;
      yield event;
    }
    // A model can still ask for a tool when none was offered; the call cap wins.
    if (event.type === 'tool_call' && tools.length > 0) {
      turn.toolCalls.push(event.call);
      yield { type: 'tool_call', ...event.call };
    }
    if (event.type === 'done') addUsage(turn.usage, event.usage);
  }
  return turn;
}

function toolResult(call: LlmToolCall, outcome: ToolOutcome): TutorEvent {
  const { id, name } = call;
  return outcome.ok
    ? { type: 'tool_result', id, name, ok: true }
    : { type: 'tool_result', id, name, ok: false, error: outcome.error };
}

function noUsage(): TokenUsage {
  return { inputTokens: 0, outputTokens: 0 };
}

function addUsage(total: TokenUsage, more: TokenUsage): void {
  total.inputTokens += more.inputTokens;
  total.outputTokens += more.outputTokens;
}
