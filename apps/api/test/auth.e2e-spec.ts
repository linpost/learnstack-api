import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { App } from 'supertest/types.js';
import { createTestApp } from './support/create-test-app.js';
import { gql } from './support/gql.js';

const SIGN_UP = `
  mutation SignUp($input: SignUpInput!) {
    signUp(input: $input) {
      accessToken
      user { id email name role }
      organization { id slug plan }
    }
  }
`;

const LOGIN = `
  mutation Login($input: LoginInput!) {
    login(input: $input) {
      accessToken
      user { id }
    }
  }
`;

const PASSWORD = 'correct horse battery staple';

interface SignUpVariables {
  orgName: string;
  orgSlug: string;
  name: string;
  email: string;
  password: string;
}

interface AuthResult {
  accessToken: string;
  user: { id: string; email: string; name: string; role: string };
  organization: { id: string; slug: string; plan: string };
}

function uniqueSlug(prefix = 'acme'): string {
  return `${prefix}-${randomUUID().slice(0, 8)}`;
}

function signUpInput(
  overrides: Partial<SignUpVariables> = {},
): SignUpVariables {
  return {
    orgName: 'Acme',
    orgSlug: uniqueSlug(),
    name: 'Ada',
    email: 'ada@acme.dev',
    password: PASSWORD,
    ...overrides,
  };
}

function tokenClaims(token: string): Record<string, unknown> {
  const payload = token.split('.')[1] ?? '';
  return JSON.parse(
    Buffer.from(payload, 'base64url').toString('utf8'),
  ) as Record<string, unknown>;
}

describe('auth', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  async function signUp(input: SignUpVariables): Promise<AuthResult> {
    const res = await gql(app, SIGN_UP, { input }).expect(200);
    expect(res.body.errors).toBeUndefined();
    return res.body.data.signUp as AuthResult;
  }

  it('signs up an organization with its first admin', async () => {
    const input = signUpInput();
    const result = await signUp(input);

    expect(result.user).toMatchObject({
      email: 'ada@acme.dev',
      name: 'Ada',
      role: 'ADMIN',
    });
    expect(result.organization).toMatchObject({
      slug: input.orgSlug,
      plan: 'FREE',
    });
    expect(tokenClaims(result.accessToken)).toMatchObject({
      sub: result.user.id,
      orgId: result.organization.id,
      role: 'admin',
    });
  });

  it('rejects a slug that is already taken', async () => {
    const input = signUpInput();
    await signUp(input);

    const res = await gql(app, SIGN_UP, {
      input: { ...input, email: 'grace@acme.dev' },
    }).expect(200);

    expect(res.body.errors).toEqual([
      expect.objectContaining({
        message: 'Organization slug already taken',
        extensions: { code: 'BAD_USER_INPUT' },
      }),
    ]);
  });

  it('rejects invalid input with every validation message', async () => {
    const res = await gql(app, SIGN_UP, {
      input: signUpInput({ email: 'not-an-email', password: 'short' }),
    }).expect(200);

    expect(res.body.errors[0].extensions).toEqual({
      code: 'BAD_USER_INPUT',
      details: expect.arrayContaining([
        expect.stringContaining('email'),
        expect.stringContaining('password'),
      ]),
    });
  });

  it('logs in with the same credentials, whatever the email case', async () => {
    const input = signUpInput();
    const { user } = await signUp(input);

    const res = await gql(app, LOGIN, {
      input: {
        orgSlug: input.orgSlug,
        email: 'ADA@acme.dev',
        password: PASSWORD,
      },
    }).expect(200);

    expect(res.body.data.login.user.id).toBe(user.id);
    expect(
      tokenClaims(res.body.data.login.accessToken as string),
    ).toMatchObject({ sub: user.id });
  });

  it('answers every failed login with the same error', async () => {
    const input = signUpInput();
    await signUp(input);
    const attempts = [
      {
        orgSlug: input.orgSlug,
        email: input.email,
        password: 'wrong password',
      },
      { orgSlug: input.orgSlug, email: 'nobody@acme.dev', password: PASSWORD },
      {
        orgSlug: uniqueSlug('missing'),
        email: input.email,
        password: PASSWORD,
      },
    ];

    for (const attempt of attempts) {
      const res = await gql(app, LOGIN, { input: attempt }).expect(200);
      expect(res.body.errors).toEqual([
        expect.objectContaining({
          message: 'Invalid credentials',
          extensions: { code: 'UNAUTHENTICATED' },
        }),
      ]);
    }
  });

  it.each(['passwordHash', 'orgId'])('never exposes User.%s', async field => {
    const res = await gql(
      app,
      `mutation SignUp($input: SignUpInput!) {
        signUp(input: $input) { user { ${field} } }
      }`,
      { input: signUpInput() },
    ).expect(400);

    expect(res.body.errors[0].extensions.code).toBe(
      'GRAPHQL_VALIDATION_FAILED',
    );
  });
});
