import type {
  ApolloServerPlugin,
  BaseContext,
  GraphQLRequestListener,
} from '@apollo/server';
import { Plugin } from '@nestjs/apollo';
import { Logger } from '@nestjs/common';
import { AppConfig } from '~/platform/config/app-config.js';
import { QueryCounter } from '~/platform/database/query-counter.js';

@Plugin()
export class GraphqlOperationLoggingPlugin implements ApolloServerPlugin {
  private readonly logger = new Logger('GraphQL');
  private readonly exposeQueryCount: boolean;

  constructor(config: AppConfig) {
    this.exposeQueryCount = config.get('NODE_ENV') !== 'production';
  }

  requestDidStart(): Promise<GraphQLRequestListener<BaseContext>> {
    const startedAt = performance.now();
    const { logger, exposeQueryCount } = this;
    return Promise.resolve({
      willSendResponse({ operationName, operation, response }) {
        const dbQueries = QueryCounter.current();
        const result =
          response.body.kind === 'single' ? response.body.singleResult : null;
        logger.log(
          {
            operationName: operationName ?? null,
            operationType: operation?.operation ?? null,
            durationMs: Math.round(performance.now() - startedAt),
            dbQueries,
            errorCodes: result?.errors?.map(error => error.extensions?.code),
          },
          'graphql operation',
        );
        if (exposeQueryCount && result) {
          result.extensions = { ...result.extensions, dbQueries };
        }
        return Promise.resolve();
      },
    });
  }
}
