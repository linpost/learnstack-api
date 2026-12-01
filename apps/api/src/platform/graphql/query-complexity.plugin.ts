import type {
  ApolloServerPlugin,
  BaseContext,
  GraphQLRequestListener,
} from '@apollo/server';
import { Plugin } from '@nestjs/apollo';
import { GraphQLError } from 'graphql';
import {
  fieldExtensionsEstimator,
  getComplexity,
  simpleEstimator,
} from 'graphql-query-complexity';
import { MAX_QUERY_COMPLEXITY } from './query-limits.js';

@Plugin()
export class QueryComplexityPlugin implements ApolloServerPlugin {
  requestDidStart(): Promise<GraphQLRequestListener<BaseContext>> {
    return Promise.resolve({
      didResolveOperation({ schema, document, request }) {
        const complexity = getComplexity({
          schema,
          query: document,
          operationName: request.operationName,
          variables: request.variables,
          estimators: [
            fieldExtensionsEstimator(),
            simpleEstimator({ defaultComplexity: 1 }),
          ],
        });
        if (complexity > MAX_QUERY_COMPLEXITY) {
          throw new GraphQLError(
            `Query complexity ${complexity} exceeds the maximum of ${MAX_QUERY_COMPLEXITY}`,
            {
              extensions: {
                code: 'GRAPHQL_VALIDATION_FAILED',
                http: { status: 400 },
              },
            },
          );
        }
        return Promise.resolve();
      },
    });
  }
}
