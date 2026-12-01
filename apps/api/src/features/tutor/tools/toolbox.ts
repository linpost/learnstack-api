import { z } from 'zod';
import type { LlmTool, LlmToolCall } from '~/platform/llm/llm.types.js';
import { DomainError } from '~/platform/errors/domain-errors.js';
import type { TutorTool, TutorToolContext } from './tutor-tool.js';

export type ToolOutcome =
  { ok: true; content: string } | { ok: false; error: string; content: string };

export interface ToolRunner {
  readonly definitions: LlmTool[];
  run(call: LlmToolCall): Promise<ToolOutcome>;
}

export class Toolbox implements ToolRunner {
  constructor(
    private readonly tools: readonly TutorTool[],
    private readonly context: TutorToolContext,
  ) {}

  get definitions(): LlmTool[] {
    return [...this.tools];
  }

  async run(call: LlmToolCall): Promise<ToolOutcome> {
    const tool = this.tools.find(candidate => candidate.name === call.name);
    if (!tool) return failure('UNKNOWN_TOOL', `No tool named ${call.name}`);
    try {
      const result = await tool.execute(call.arguments, this.context);
      return { ok: true, content: JSON.stringify(result) };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return failure('BAD_USER_INPUT', z.prettifyError(error));
      }
      if (error instanceof DomainError) {
        return failure(error.code, error.message);
      }
      throw error;
    }
  }
}

function failure(error: string, message: string): ToolOutcome {
  return { ok: false, error, content: JSON.stringify({ error, message }) };
}
