import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { RequestLoaders } from './request-loaders.js';

export interface LoadersContext {
  loaders: RequestLoaders;
}

export const Loaders = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestLoaders =>
    GqlExecutionContext.create(context).getContext<LoadersContext>().loaders,
);
