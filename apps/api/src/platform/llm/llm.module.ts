import { Module } from '@nestjs/common';
import { AppConfig } from '~/platform/config/app-config.js';
import { LlmProvider } from './llm-provider.js';
import { MockLlmProvider } from './mock-llm.provider.js';

function createProvider(config: AppConfig): LlmProvider {
  switch (config.get('LLM_PROVIDER')) {
    case 'mock':
      return new MockLlmProvider({
        tokenDelayMs: config.get('LLM_MOCK_TOKEN_DELAY_MS'),
      });
  }
}

@Module({
  providers: [
    { provide: LlmProvider, inject: [AppConfig], useFactory: createProvider },
  ],
  exports: [LlmProvider],
})
export class LlmModule {}
