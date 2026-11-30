import mongoose from 'mongoose';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { AppConfigModule } from './platform/config/app-config.module.js';
import { LoggerModule } from 'nestjs-pino';
import { AppConfig } from './platform/config/app-config.js';
import { loggerParams } from './platform/logging/logger.params.js';
import { HealthModule } from './platform/health/health.module.js';
import { graphqlOptions } from './platform/graphql/graphql.options.js';
import { PingResolver } from './platform/graphql/ping.resolver.js';
import { GraphqlOperationLoggingPlugin } from './platform/logging/graphql-operation-logging.plugin.js';
import { tenantScopePlugin } from './platform/tenancy/tenant-scope.plugin.js';

mongoose.plugin(tenantScopePlugin);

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
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      inject: [AppConfig],
      useFactory: graphqlOptions,
    }),
    HealthModule,
  ],
  providers: [PingResolver, GraphqlOperationLoggingPlugin],
})
export class AppModule {}
