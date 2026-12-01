import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import type { App } from 'supertest/types.js';
import { Role } from '~/features/users/role.js';
import { UsersRepository } from '~/features/users/users.repository.js';
import { TenantContext } from '~/platform/tenancy/tenant-context.js';
import { gql } from './gql.js';

const SIGN_UP = `
  mutation SignUp($input: SignUpInput!) {
    signUp(input: $input) { accessToken user { id } organization { id } }
  }
`;

export interface TestMember {
  id: string;
  token: string;
}

export interface TestTenant {
  orgId: string;
  admin: TestMember;
  instructor: TestMember;
  otherInstructor: TestMember;
  learner: TestMember;
  otherLearner: TestMember;
}

interface SignUpPayload {
  accessToken: string;
  user: { id: string };
  organization: { id: string };
}

export async function createTenant(
  app: INestApplication<App>,
): Promise<TestTenant> {
  const res = await gql(app, SIGN_UP, {
    input: {
      orgName: 'Test org',
      orgSlug: `org-${randomUUID().slice(0, 8)}`,
      name: 'Admin',
      email: 'admin@test.dev',
      password: 'correct horse battery staple',
    },
  }).expect(200);
  const signUp = res.body.data.signUp as SignUpPayload;
  const orgId = new Types.ObjectId(signUp.organization.id);
  const users = app.get(UsersRepository);
  const jwt = app.get(JwtService);

  async function member(role: Role, email: string): Promise<TestMember> {
    const user = await TenantContext.run({ kind: 'tenant', orgId }, () =>
      users.create({
        email,
        name: email,
        role,
        passwordHash: 'unused-in-tests',
      }),
    );
    const id = user._id.toHexString();
    const token = await jwt.signAsync({
      sub: id,
      orgId: signUp.organization.id,
      role,
    });
    return { id, token };
  }

  return {
    orgId: signUp.organization.id,
    admin: { id: signUp.user.id, token: signUp.accessToken },
    instructor: await member(Role.INSTRUCTOR, 'instructor@test.dev'),
    otherInstructor: await member(Role.INSTRUCTOR, 'instructor2@test.dev'),
    learner: await member(Role.LEARNER, 'learner@test.dev'),
    otherLearner: await member(Role.LEARNER, 'learner2@test.dev'),
  };
}
