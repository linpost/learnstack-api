import { Test } from '@nestjs/testing';
import { AppConfigModule } from '~/platform/config/app-config.module.js';
import { LlmProvider } from './llm-provider.js';
import { LlmModule } from './llm.module.js';
import { MockLlmProvider } from './mock-llm.provider.js';

describe('LlmModule', () => {
  it('provides the mock provider by default', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, LlmModule],
    }).compile();

    expect(moduleRef.get(LlmProvider)).toBeInstanceOf(MockLlmProvider);
    await moduleRef.close();
  });
});
