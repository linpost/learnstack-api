import { Types } from 'mongoose';
import { z } from 'zod';
import type { Actor } from '~/features/auth/actor.js';
import type { LlmTool } from '~/platform/llm/llm.types.js';

export interface TutorToolContext {
  actor: Actor;
  lessonId: Types.ObjectId;
  courseId: Types.ObjectId;
}

export interface TutorTool extends LlmTool {
  execute(args: unknown, context: TutorToolContext): Promise<unknown>;
}

interface ToolDefinition<Parameters extends z.ZodType> {
  name: string;
  description: string;
  parameters: Parameters;
  run: (
    args: z.output<Parameters>,
    context: TutorToolContext,
  ) => Promise<unknown>;
}

export function defineTool<Parameters extends z.ZodType>({
  run,
  ...definition
}: ToolDefinition<Parameters>): TutorTool {
  return {
    ...definition,
    execute: (args, context) => run(definition.parameters.parse(args), context),
  };
}

export const objectIdArgument = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'must be a 24-character hex id');

export function objectIdOr(
  id: string | undefined,
  fallback: Types.ObjectId,
): Types.ObjectId {
  return id ? new Types.ObjectId(id) : fallback;
}
