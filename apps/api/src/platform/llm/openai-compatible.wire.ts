import { z } from 'zod';
import type {
  FinishReason,
  LlmMessage,
  LlmTool,
  LlmToolCall,
  TokenUsage,
} from './llm.types.js';

export interface WireToolCallDelta {
  index: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}

export interface WireChunk {
  choices?: Array<{
    delta?: { content?: string | null; tool_calls?: WireToolCallDelta[] };
    finish_reason?: string | null;
  }>;
  usage?: WireUsage | null;
}

export interface WireCompletion {
  choices?: Array<{ message?: { content?: string | null } }>;
  usage?: WireUsage | null;
}

interface WireUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
}

export function toWireMessage(message: LlmMessage): object {
  switch (message.role) {
    case 'system':
    case 'user':
      return { role: message.role, content: message.content };
    case 'assistant':
      return {
        role: 'assistant',
        content: message.content || null,
        tool_calls: message.toolCalls?.map(call => ({
          id: call.id,
          type: 'function',
          function: {
            name: call.name,
            arguments: JSON.stringify(call.arguments),
          },
        })),
      };
    case 'tool':
      return {
        role: 'tool',
        tool_call_id: message.toolCallId,
        content: message.content,
      };
  }
}

export function toWireTool(tool: LlmTool): object {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: jsonSchemaOf(tool.parameters),
    },
  };
}

export function jsonSchemaOf(schema: z.ZodType): object {
  const { $schema: _dialect, ...rest } = z.toJSONSchema(schema);
  return rest;
}

export function toUsage(usage: WireUsage | null | undefined): TokenUsage {
  return {
    inputTokens: usage?.prompt_tokens ?? 0,
    outputTokens: usage?.completion_tokens ?? 0,
  };
}

export function toFinishReason(
  reason: string | null | undefined,
  hasToolCalls: boolean,
): FinishReason {
  if (hasToolCalls) return 'tool_calls';
  return reason === 'length' ? 'length' : 'stop';
}

export function parseJsonOrRaw(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export class ToolCallAssembler {
  private readonly calls = new Map<
    number,
    { id: string; name: string; arguments: string }
  >();

  add(delta: WireToolCallDelta): void {
    const call = this.calls.get(delta.index) ?? {
      id: '',
      name: '',
      arguments: '',
    };
    call.id ||= delta.id ?? '';
    call.name += delta.function?.name ?? '';
    call.arguments += delta.function?.arguments ?? '';
    this.calls.set(delta.index, call);
  }

  complete(): LlmToolCall[] {
    return [...this.calls.entries()]
      .sort(([a], [b]) => a - b)
      .map(([index, call]) => ({
        id: call.id || `call-${index}`,
        name: call.name,
        arguments: call.arguments ? parseJsonOrRaw(call.arguments) : {},
      }));
  }
}
