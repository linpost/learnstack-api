import type {
  ApolloServerPlugin,
  BaseContext,
  GraphQLRequestListener,
} from '@apollo/server';
import { Plugin } from '@nestjs/apollo';
import { Logger } from '@nestjs/common';

@Plugin()
export class GraphqlOperationLoggingPlugin implements ApolloServerPlugin {
  private readonly logger = new Logger('GraphQL');

  requestDidStart(): Promise<GraphQLRequestListener<BaseContext>> {
    const startedAt = performance.now();
    const logger = this.logger;
    return Promise.resolve({
      willSendResponse({ operationName, operation, errors }) {
        logger.log(
          {
            operationName: operationName ?? null,
            operationType: operation?.operation ?? null,
            durationMs: Math.round(performance.now() - startedAt),
            errorCount: errors?.length,
          },
          'graphql operation',
        );
        return Promise.resolve();
      },
    });
  }
}
