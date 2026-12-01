import { LlmProviderError } from './llm-provider.error.js';
import { LlmProvider } from './llm-provider.js';
import type {
  LlmMessage,
  LlmStreamEvent,
  LlmTool,
  StructuredRequest,
  StructuredResult,
} from './llm.types.js';
import {
  jsonSchemaOf,
  parseJsonOrRaw,
  toFinishReason,
  ToolCallAssembler,
  toUsage,
  toWireMessage,
  toWireTool,
  type WireChunk,
  type WireCompletion,
} from './openai-compatible.wire.js';
import { sseData } from './server-sent-events.js';

const ERROR_DETAIL_LIMIT = 300;

export interface OpenAiCompatibleOptions {
  name: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
  fetch?: typeof fetch;
}

export class OpenAiCompatibleProvider extends LlmProvider {
  readonly name: string;
  readonly model: string;
  private readonly endpoint: string;
  private readonly fetch: typeof fetch;

  constructor(private readonly options: OpenAiCompatibleOptions) {
    super();
    this.name = options.name;
    this.model = options.model;
    this.endpoint = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    this.fetch = options.fetch ?? fetch;
  }

  async *stream(
    messages: LlmMessage[],
    tools: LlmTool[],
    signal: AbortSignal,
  ): AsyncIterable<LlmStreamEvent> {
    const response = await this.post(
      {
        messages: messages.map(toWireMessage),
        tools: tools.length > 0 ? tools.map(toWireTool) : undefined,
        stream: true,
        stream_options: { include_usage: true },
      },
      signal,
    );
    const toolCalls = new ToolCallAssembler();
    let finishReason: string | null | undefined;
    let usage: WireChunk['usage'];

    for await (const data of sseData(bodyOf(response))) {
      const chunk = JSON.parse(data) as WireChunk;
      const choice = chunk.choices?.[0];
      if (choice?.delta?.content) {
        yield { type: 'token', text: choice.delta.content };
      }
      for (const delta of choice?.delta?.tool_calls ?? []) toolCalls.add(delta);
      finishReason = choice?.finish_reason ?? finishReason;
      usage = chunk.usage ?? usage;
    }

    const calls = toolCalls.complete();
    for (const call of calls) yield { type: 'tool_call', call };
    yield {
      type: 'done',
      usage: toUsage(usage),
      finishReason: toFinishReason(finishReason, calls.length > 0),
    };
  }

  async generateStructured(
    request: StructuredRequest,
    signal: AbortSignal,
  ): Promise<StructuredResult> {
    const response = await this.post(
      {
        messages: request.messages.map(toWireMessage),
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: request.schemaName,
            schema: jsonSchemaOf(request.schema),
          },
        },
      },
      signal,
    );
    const completion = (await response.json()) as WireCompletion;
    const content = completion.choices?.[0]?.message?.content ?? '';
    return { data: parseJsonOrRaw(content), usage: toUsage(completion.usage) };
  }

  private async post(body: object, signal: AbortSignal): Promise<Response> {
    const response = await this.fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(this.options.apiKey
          ? { authorization: `Bearer ${this.options.apiKey}` }
          : {}),
      },
      body: JSON.stringify({ model: this.model, ...body }),
      signal,
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, ERROR_DETAIL_LIMIT);
      throw new LlmProviderError(this.name, response.status, detail);
    }
    return response;
  }
}

function bodyOf(response: Response): ReadableStream<Uint8Array> {
  if (!response.body) throw new Error('Streaming response has no body');
  return response.body;
}
