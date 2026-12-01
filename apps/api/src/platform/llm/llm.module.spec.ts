import { Test } from '@nestjs/testing';
import { AppConfigModule } from '~/platform/config/app-config.module.js';
import type { AppConfig } from '~/platform/config/app-config.js';
import type { Env } from '~/platform/config/env.schema.js';
import { LlmProvider } from './llm-provider.js';
import { createLlmProvider, LlmModule, OLLAMA_DEFAULTS } from './llm.module.js';
import { MockLlmProvider } from './mock-llm.provider.js';
import { OpenAiCompatibleProvider } from './openai-compatible.provider.js';

function configWith(values: Partial<Env>): AppConfig {
  const env: Partial<Env> = { LLM_MOCK_TOKEN_DELAY_MS: 0, ...values };
  return { get: (key: keyof Env) => env[key] } as AppConfig;
}

describe('LlmModule', () => {
  it('provides the mock provider by default', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, LlmModule],
    }).compile();

    expect(moduleRef.get(LlmProvider)).toBeInstanceOf(MockLlmProvider);
    await moduleRef.close();
  });
});

describe('createLlmProvider', () => {
  it('uses the local Ollama defaults for the ollama preset', () => {
    const provider = createLlmProvider(configWith({ LLM_PROVIDER: 'ollama' }));

    expect(provider).toBeInstanceOf(OpenAiCompatibleProvider);
    expect(provider).toMatchObject({
      name: 'ollama',
      model: OLLAMA_DEFAULTS.model,
    });
  });

  it('lets the ollama preset override its model', () => {
    const provider = createLlmProvider(
      configWith({ LLM_PROVIDER: 'ollama', LLM_MODEL: 'qwen3' }),
    );

    expect(provider.model).toBe('qwen3');
  });

  it('builds an openai-compatible provider from explicit settings', () => {
    const provider = createLlmProvider(
      configWith({
        LLM_PROVIDER: 'openai-compatible',
        LLM_BASE_URL: 'https://llm.example.com/v1',
        LLM_MODEL: 'hosted-model',
        LLM_API_KEY: 'key',
      }),
    );

    expect(provider).toMatchObject({
      name: 'openai-compatible',
      model: 'hosted-model',
    });
  });
});
