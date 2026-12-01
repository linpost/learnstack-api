import type { INestApplication } from '@nestjs/common';
import { getIntrospectionQuery } from 'graphql';
import type { Response } from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from './support/create-test-app.js';
import { gqlAs } from './support/gql.js';
import { createTenant, type TestTenant } from './support/tenant.fixture.js';

const CATALOG = `
  query Catalog($first: Int) {
    courses(first: $first) {
      edges {
        node {
          title
          stats { enrolledCount }
          lessons {
            title
            myProgress { completed }
          }
        }
      }
    }
  }
`;

const AT_DEPTH_LIMIT = `
  query AtDepthLimit {
    myEnrollments(first: 1) {
      edges {
        node {
          course {
            lessons {
              course {
                lessons { title }
              }
            }
          }
        }
      }
    }
  }
`;

const TOO_DEEP = `
  query TooDeep {
    myEnrollments {
      edges {
        node {
          course {
            lessons {
              course {
                lessons {
                  course { title }
                }
              }
            }
          }
        }
      }
    }
  }
`;

function expectRejected(res: Response, message: RegExp): void {
  expect(res.status).toBe(400);
  expect(res.body.errors).toEqual([
    expect.objectContaining({
      message: expect.stringMatching(message),
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    }),
  ]);
}

describe('query limits', () => {
  let app: INestApplication<App>;
  let tenant: TestTenant;

  beforeAll(async () => {
    app = await createTestApp();
    tenant = await createTenant(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('accepts the catalog query at the default page size', async () => {
    const res = await gqlAs(app, tenant.learner.token, CATALOG, {}).expect(200);

    expect(res.body.errors).toBeUndefined();
  });

  it('rejects the same query when a large page makes it too expensive', async () => {
    const res = await gqlAs(app, tenant.learner.token, CATALOG, { first: 50 });

    expectRejected(res, /complexity \d+ exceeds the maximum of 1000/);
  });

  it('accepts a query at exactly the depth limit', async () => {
    const res = await gqlAs(app, tenant.learner.token, AT_DEPTH_LIMIT).expect(
      200,
    );

    expect(res.body.errors).toBeUndefined();
  });

  it('rejects a query nested deeper than the limit', async () => {
    const res = await gqlAs(app, tenant.learner.token, TOO_DEEP);

    expectRejected(res, /exceeds operation depth limits/);
  });

  it('rejects before running any resolver', async () => {
    const res = await gqlAs(app, tenant.learner.token, CATALOG, { first: 50 });

    expect(res.body.data).toBeUndefined();
    expect(res.body.extensions).toEqual({ dbQueries: 0 });
  });

  it('still allows the full introspection query used by GraphiQL', async () => {
    const res = await gqlAs(
      app,
      tenant.learner.token,
      getIntrospectionQuery(),
    ).expect(200);

    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.__schema.queryType).toMatchObject({ name: 'Query' });
  });
});
