import {
  MiddlewareConsumer,
  Module,
  NestModule,
  ValidationPipe,
} from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { AppConfigModule } from './platform/config/app-config.module.js';
import { LoggerModule } from 'nestjs-pino';
import { AppConfig } from './platform/config/app-config.js';
import { loggerParams } from './platform/logging/logger.params.js';
import { HealthModule } from './platform/health/health.module.js';
import { graphqlOptions } from './platform/graphql/graphql.options.js';
import { GraphqlOperationLoggingPlugin } from './platform/logging/graphql-operation-logging.plugin.js';
import { configureMongoose } from './platform/database/configure-mongoose.js';
import { OrganizationsModule } from './features/organizations/organizations.module.js';
import { UsersModule } from './features/users/users.module.js';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AuthModule } from './features/auth/auth.module.js';
import { tenantScopeMiddleware } from './platform/tenancy/tenant-scope.middleware.js';
import { CoursesModule } from './features/courses/courses.module.js';
import { LessonsModule } from './features/lessons/lessons.module.js';
import { EnrollmentsModule } from './features/enrollments/enrollments.module.js';
import { Connection } from 'mongoose';
import { QueryCounter } from './platform/database/query-counter.js';
import { queryCountMiddleware } from './platform/database/query-count.middleware.js';
import { QueryComplexityPlugin } from './platform/graphql/query-complexity.plugin.js';
import { DomainErrorFilter } from './platform/errors/domain-error.filter.js';
import { TutorModule } from './features/tutor/tutor.module.js';
import { QuizzesModule } from './features/quizzes/quizzes.module.js';

configureMongoose();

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
        monitorCommands: true,
        connectionFactory: (connection: Connection) =>
          QueryCounter.observe(connection),
      }),
    }),
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      inject: [AppConfig],
      useFactory: graphqlOptions,
    }),
    HealthModule,
    OrganizationsModule,
    UsersModule,
    AuthModule,
    CoursesModule,
    LessonsModule,
    EnrollmentsModule,
    TutorModule,
    QuizzesModule,
  ],
  providers: [
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    },
    { provide: APP_FILTER, useClass: DomainErrorFilter },
    GraphqlOperationLoggingPlugin,
    QueryComplexityPlugin,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(tenantScopeMiddleware, queryCountMiddleware).forRoutes('*');
  }
}
