import type { Request, Response } from 'express';
import type { ApolloDriverConfig } from '@nestjs/apollo';
import { fileURLToPath } from 'node:url';
import type { AppConfig } from '~/platform/config/app-config.js';
import { formatError } from './format-error.js';
import { RequestLoaders } from './loaders/request-loaders.js';

const SCHEMA_FILE = fileURLToPath(
  new URL('../../../schema.graphql', import.meta.url),
);

export function graphqlOptions(config: AppConfig): ApolloDriverConfig {
  const environment = config.get('NODE_ENV');
  const isProduction = environment === 'production';
  return {
    autoSchemaFile: isProduction ? true : SCHEMA_FILE,
    sortSchema: true,
    graphiql: environment === 'development',
    introspection: !isProduction,
    formatError,
    context: ({ req, res }: { req: Request; res: Response }) => ({
      req,
      res,
      loaders: new RequestLoaders(),
    }),
  };
}
