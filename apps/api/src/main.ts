import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '~/app.module.js';
import { AppConfig } from '~/platform/config/app-config.js';
import { Logger, LoggerErrorInterceptor } from 'nestjs-pino';
import { serveDemoPage } from '~/platform/demo/demo-page.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  app.useGlobalInterceptors(new LoggerErrorInterceptor());
  app.enableShutdownHooks();
  serveDemoPage(app);
  await app.listen(app.get(AppConfig).get('PORT'));
}
await bootstrap();
