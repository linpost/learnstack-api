import type {
  LlmMessage,
  LlmStreamEvent,
  LlmTool,
  StructuredRequest,
  StructuredResult,
} from './llm.types.js';

export abstract class LlmProvider {
  abstract readonly name: string;
  abstract readonly model: string;

  abstract stream(
    messages: LlmMessage[],
    tools: LlmTool[],
    signal: AbortSignal,
  ): AsyncIterable<LlmStreamEvent>;

  abstract generateStructured(
    request: StructuredRequest,
    signal: AbortSignal,
  ): Promise<StructuredResult>;
}
