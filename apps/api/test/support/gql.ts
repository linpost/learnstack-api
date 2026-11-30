import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';

export function gql(
  app: INestApplication<App>,
  query: string,
  variables?: object,
): request.Test {
  return request(app.getHttpServer())
    .post('/graphql')
    .send({ query, variables });
}
