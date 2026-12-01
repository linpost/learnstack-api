import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from './support/create-test-app.js';

describe('graphql', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers a query', async () => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .send({ query: '{ __typename }' })
      .expect(200);
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data).toEqual({ __typename: 'Query' });
  });

  it('rejects an unknown field with a typed code', async () => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .send({ query: '{ nope }' })
      .expect(400);
    expect(res.body).toMatchObject({
      errors: [{ extensions: { code: 'GRAPHQL_VALIDATION_FAILED' } }],
    });
  });

  it.each([
    ['missing', {}],
    ['incomplete', { input: { orgName: 'Acme' } }],
  ])(
    'answers %s variables with 400 BAD_USER_INPUT',
    async (_label, variables) => {
      const res = await request(app.getHttpServer())
        .post('/graphql')
        .send({
          query:
            'mutation SignUp($input: SignUpInput!) { signUp(input: $input) { accessToken } }',
          variables,
        })
        .expect(400);
      expect(res.body.errors).toEqual([
        {
          message: expect.stringContaining('$input'),
          extensions: { code: 'BAD_USER_INPUT' },
        },
      ]);
    },
  );

  it('blocks simple GET requests as potential CSRF', async () => {
    await request(app.getHttpServer())
      .get('/graphql')
      .query({ query: '{ ping }' })
      .expect(400);
  });
});
