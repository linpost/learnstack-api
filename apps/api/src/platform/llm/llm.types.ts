import type { z } from 'zod';

export interface LlmToolCall {
  id: string;
  name: string;
  arguments: unknown;
}

export type LlmMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: LlmToolCall[] }
  | { role: 'tool'; toolCallId: string; content: string };

export interface LlmTool {
  name: string;
  description: string;
  parameters: z.ZodType;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export type FinishReason = 'stop' | 'tool_calls' | 'length';

export type LlmStreamEvent =
  | { type: 'token'; text: string }
  | { type: 'tool_call'; call: LlmToolCall }
  | { type: 'done'; usage: TokenUsage; finishReason: FinishReason };

export interface StructuredRequest {
  messages: LlmMessage[];
  schema: z.ZodType;
  schemaName: string;
}

export interface StructuredResult {
  data: unknown;
  usage: TokenUsage;
}
