import { Module } from '@nestjs/common';
import { AppConfig } from '~/platform/config/app-config.js';
import { LlmProvider } from './llm-provider.js';
import { MockLlmProvider } from './mock-llm.provider.js';
import { OpenAiCompatibleProvider } from './openai-compatible.provider.js';

export const OLLAMA_DEFAULTS = {
  baseUrl: 'http://localhost:11434/v1',
  model: 'llama3.2',
};

export function createLlmProvider(config: AppConfig): LlmProvider {
  switch (config.get('LLM_PROVIDER')) {
    case 'mock':
      return new MockLlmProvider({
        tokenDelayMs: config.get('LLM_MOCK_TOKEN_DELAY_MS'),
      });
    case 'ollama':
      return new OpenAiCompatibleProvider({
        name: 'ollama',
        baseUrl: config.get('LLM_BASE_URL') ?? OLLAMA_DEFAULTS.baseUrl,
        model: config.get('LLM_MODEL') ?? OLLAMA_DEFAULTS.model,
      });
    case 'openai-compatible':
      return new OpenAiCompatibleProvider({
        name: 'openai-compatible',
        baseUrl: required(config.get('LLM_BASE_URL'), 'LLM_BASE_URL'),
        model: required(config.get('LLM_MODEL'), 'LLM_MODEL'),
        apiKey: config.get('LLM_API_KEY'),
      });
  }
}

function required(value: string | undefined, name: string): string {
  if (value === undefined) throw new Error(`${name} is required`);
  return value;
}

@Module({
  providers: [
    {
      provide: LlmProvider,
      inject: [AppConfig],
      useFactory: createLlmProvider,
    },
  ],
  exports: [LlmProvider],
})
export class LlmModule {}
