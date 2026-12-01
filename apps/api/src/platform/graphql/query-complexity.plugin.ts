import type {
  ApolloServerPlugin,
  BaseContext,
  GraphQLRequestContextDidResolveOperation,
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
      didResolveOperation(context) {
        const complexity = complexityOf(context);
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

function complexityOf({
  schema,
  document,
  request,
}: GraphQLRequestContextDidResolveOperation<BaseContext>): number {
  try {
    return getComplexity({
      schema,
      query: document,
      operationName: request.operationName,
      variables: request.variables,
      estimators: [
        fieldExtensionsEstimator(),
        simpleEstimator({ defaultComplexity: 1 }),
      ],
    });
  } catch (error) {
    // getComplexity coerces variables before Apollo does, so invalid variables surface here first.
    // Matched by name, not instanceof: under Vitest this file and graphql-query-complexity load different graphql copies.
    if (!(error instanceof Error && error.name === 'GraphQLError')) throw error;
    throw new GraphQLError(error.message, {
      extensions: { code: 'BAD_USER_INPUT', http: { status: 400 } },
    });
  }
}
