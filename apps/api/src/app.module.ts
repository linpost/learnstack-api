import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/app-config.module.js';
import { LoggerModule } from 'nestjs-pino';
import { AppConfig } from './config/app-config.js';
import { loggerParams } from './common/logging/logger.params.js';
import { HealthModule } from './health/health.module.js';
import { MongooseModule } from '@nestjs/mongoose';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: loggerParams,
    }),
    MongooseModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        uri: config.get('MONGODB_URI'),
        serverSelectionTimeoutMS: 5000,
      }),
    }),
    HealthModule,
  ],
})
export class AppModule {}
