import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { envSchema } from './env.schema.js';
import { AppConfig } from './app-config.js';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      cache: true,
      skipProcessEnv: true,
      validationSchema: envSchema,
    }),
  ],
  providers: [AppConfig],
  exports: [AppConfig],
})
export class AppConfigModule {}
