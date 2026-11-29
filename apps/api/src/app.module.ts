import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AppConfigModule } from './config/app-config.module.js';
import { LoggerModule } from 'nestjs-pino';
import { AppConfig } from './config/app-config.js';
import { loggerParams } from './common/logging/logger.params.js';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: loggerParams,
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
