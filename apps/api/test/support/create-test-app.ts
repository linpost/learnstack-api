import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import { AppModule } from '~/app.module.js';
import { serveDemoPage } from '~/platform/demo/demo-page.js';
import { AppConfig } from '~/platform/config/app-config.js';
import type { Env } from '~/platform/config/env.schema.js';

class TestAppConfig extends AppConfig {
  constructor(
    config: ConfigService<Env, true>,
    private readonly overrides: Partial<Env>,
  ) {
    super(config);
  }

  override get<K extends keyof Env>(key: K): Env[K] {
    return this.overrides[key] ?? super.get(key);
  }
}

export async function createTestApp(
  overrides: Partial<Env> = {},
): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(AppConfig)
    .useFactory({
      factory: (config: ConfigService<Env, true>) =>
        new TestAppConfig(config, overrides),
      inject: [ConfigService],
    })
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  serveDemoPage(app);
  await app.init();
  return app;
}
