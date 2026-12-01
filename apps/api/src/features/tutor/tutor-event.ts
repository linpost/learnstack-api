import type { LlmToolCall, TokenUsage } from '~/platform/llm/llm.types.js';

export type TutorErrorCode = 'RATE_LIMITED' | 'LLM_UNAVAILABLE' | 'INTERNAL';

export type TutorEvent =
  | { type: 'token'; text: string }
  | { type: 'tool_call'; call: LlmToolCall }
  | {
      type: 'tool_result';
      id: string;
      name: string;
      ok: boolean;
      error?: string;
    }
  | { type: 'done'; usage: TokenUsage }
  | { type: 'error'; code: TutorErrorCode; message: string };
