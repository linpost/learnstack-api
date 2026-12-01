import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from './support/create-test-app.js';
import { gql } from './support/gql.js';

const SIGN_UP = `
  mutation SignUp($input: SignUpInput!) {
    signUp(input: $input) {
      accessToken
      user { id }
      organization { id }
    }
  }
`;

const ME = `
  query Me {
    me { id email role }
  }
`;

interface SignedUp {
  accessToken: string;
  user: { id: string };
  organization: { id: string };
}

describe('me', () => {
  let app: INestApplication<App>;
  let session: SignedUp;

  beforeAll(async () => {
    app = await createTestApp();
    const res = await gql(app, SIGN_UP, {
      input: {
        orgName: 'Acme',
        orgSlug: `acme-${randomUUID().slice(0, 8)}`,
        name: 'Ada',
        email: 'ada@acme.dev',
        password: 'correct horse battery staple',
      },
    }).expect(200);
    session = res.body.data.signUp as SignedUp;
  });

  afterAll(async () => {
    await app.close();
  });

  function queryMe(authorization?: string): request.Test {
    const req = gql(app, ME);
    return authorization ? req.set('authorization', authorization) : req;
  }

  function signWith(secret: string, claims: object, expiresIn = 3600): string {
    return new JwtService({ secret }).sign(claims, { expiresIn });
  }

  function claimsFor(role: string): object {
    return { sub: session.user.id, orgId: session.organization.id, role };
  }

  const testSecret = (): string => process.env.JWT_SECRET ?? '';

  it('returns the signed-in user', async () => {
    const res = await queryMe(`Bearer ${session.accessToken}`).expect(200);
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data).toEqual({
      me: { id: session.user.id, email: 'ada@acme.dev', role: 'ADMIN' },
    });
  });

  it.each([
    ['no Authorization header', (): string | undefined => undefined],
    ['a non-bearer scheme', (): string => `Basic ${session.accessToken}`],
    ['a malformed token', (): string => 'Bearer not-a-jwt'],
    [
      'a token signed with another secret',
      (): string =>
        `Bearer ${signWith('another-secret-another-secret-0123', claimsFor('admin'))}`,
    ],
    [
      'an expired token',
      (): string => `Bearer ${signWith(testSecret(), claimsFor('admin'), -10)}`,
    ],
    [
      'a valid signature with invalid claims',
      (): string => `Bearer ${signWith(testSecret(), claimsFor('superadmin'))}`,
    ],
  ])('rejects %s', async (_case, authorization) => {
    const res = await queryMe(authorization()).expect(200);

    expect(res.body.data).toBeNull();
    expect(res.body.errors).toEqual([
      expect.objectContaining({ extensions: { code: 'UNAUTHENTICATED' } }),
    ]);
  });

  it('keeps health checks public', async () => {
    await request(app.getHttpServer()).get('/health/live').expect(200);
  });
});
