import { NestFactory } from '@nestjs/core';
import { AppModule } from '~/app.module.js';
import { AppConfig } from '~/platform/config/app-config.js';
import { Logger, LoggerErrorInterceptor } from 'nestjs-pino';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.useGlobalInterceptors(new LoggerErrorInterceptor());
  app.enableShutdownHooks();
  await app.listen(app.get(AppConfig).get('PORT'));
}
await bootstrap();
