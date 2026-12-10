import { Logger } from '@nestjs/common';
import { z } from 'zod';
import {
  LlmInvalidOutputError,
  LlmUnavailableError,
  RateLimitedError,
} from '~/platform/errors/domain-errors.js';
import type { LlmProvider } from './llm-provider.js';
import { LlmProviderError } from './llm-provider.error.js';
import type {
  LlmMessage,
  StructuredRequest,
  StructuredResult,
  TokenUsage,
} from './llm.types.js';

const MAX_ATTEMPTS = 2;
const TOO_MANY_REQUESTS = 429;

const logger = new Logger('generateValidated');

export interface ValidatedRequest<
  Schema extends z.ZodType,
> extends StructuredRequest {
  schema: Schema;
}

export interface ValidatedResult<Data> {
  data: Data;
  usage: TokenUsage;
}

export async function generateValidated<Schema extends z.ZodType>(
  llm: LlmProvider,
  request: ValidatedRequest<Schema>,
  signal: AbortSignal,
): Promise<ValidatedResult<z.output<Schema>>> {
  const usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
  let messages = request.messages;
  for (let attempt = 1; ; attempt += 1) {
    const result = await callProvider(llm, { ...request, messages }, signal);
    usage.inputTokens += result.usage.inputTokens;
    usage.outputTokens += result.usage.outputTokens;
    const parsed = request.schema.safeParse(result.data);
    if (parsed.success) return { data: parsed.data, usage };
    logger.warn(
      `Invalid ${request.schemaName} output (attempt ${attempt}): ${z.prettifyError(parsed.error)}`,
    );
    if (attempt === MAX_ATTEMPTS) {
      throw new LlmInvalidOutputError(
        `The model returned an invalid ${request.schemaName} twice`,
      );
    }
    messages = [
      ...messages,
      ...correction(request.schemaName, result.data, parsed.error),
    ];
  }
}

async function callProvider(
  llm: LlmProvider,
  request: StructuredRequest,
  signal: AbortSignal,
): Promise<StructuredResult> {
  try {
    return await llm.generateStructured(request, signal);
  } catch (error) {
    throw asDomainError(error);
  }
}

function correction(
  schemaName: string,
  output: unknown,
  error: z.ZodError,
): LlmMessage[] {
  return [
    {
      role: 'assistant',
      content: typeof output === 'string' ? output : JSON.stringify(output),
    },
    {
      role: 'user',
      content: [
        `That reply does not match the ${schemaName} schema:`,
        z.prettifyError(error),
        'Reply again with only JSON that matches the schema.',
      ].join('\n'),
    },
  ];
}

function asDomainError(error: unknown): unknown {
  if (error instanceof LlmProviderError) {
    logger.warn(error.message);
    return error.status === TOO_MANY_REQUESTS
      ? new RateLimitedError('The model provider is busy, try again shortly')
      : new LlmUnavailableError('The model provider is unavailable right now');
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    logger.warn('The model provider did not answer in time');
    return new LlmUnavailableError('The model provider did not answer in time');
  }
  return error;
}
