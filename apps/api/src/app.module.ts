import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/app-config.module.js';
import { LoggerModule } from 'nestjs-pino';
import { AppConfig } from './config/app-config.js';
import { loggerParams } from './common/logging/logger.params.js';
import { HealthModule } from './health/health.module.js';
import { MongooseModule } from '@nestjs/mongoose';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { graphqlOptions } from './common/graphql/graphql.options.js';
import { PingResolver } from './common/graphql/ping.resolver.js';
import { GraphqlOperationLoggingPlugin } from './common/logging/graphql-operation-logging.plugin.js';
import { Connection } from 'mongoose';
import { tenantScopePlugin } from './tenancy/tenant-scope.plugin.js';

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
        connectionFactory: (connection: Connection) => {
          connection.plugin(tenantScopePlugin);
          return connection;
        },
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
