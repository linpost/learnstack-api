import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Types, type Connection } from 'mongoose';
import type { App } from 'supertest/types.js';
import { Organization } from '~/features/organizations/organization.schema.js';
import { Role } from '~/features/users/role.js';
import { SEED_PASSWORD } from '~/seed/seed-data.js';
import { seed } from '~/seed/seed.js';
import { TenantContext } from '~/platform/tenancy/tenant-context.js';
import { createTestApp } from './support/create-test-app.js';
import { gql, gqlAs } from './support/gql.js';
import { createTenant, type TestTenant } from './support/tenant.fixture.js';

const LOGIN = `
  mutation Login($input: LoginInput!) {
    login(input: $input) { accessToken }
  }
`;

const CATALOG = `
  query Catalog {
    courses(first: 10) {
      edges { node { title myEnrollment { completedLessonIds } } }
    }
  }
`;

const CREATE_COURSE = `
  mutation CreateCourse($input: CreateCourseInput!) {
    createCourse(input: $input) { id }
  }
`;

interface Counts {
  users: number;
  courses: number;
  lessons: number;
  enrollments: number;
}

describe('seed', () => {
  let app: INestApplication<App>;
  let other: TestTenant;

  beforeAll(async () => {
    app = await createTestApp();
    other = await createTenant(app);
    await gqlAs(app, other.instructor.token, CREATE_COURSE, {
      input: { title: 'Not seed data', description: '' },
    }).expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  const connection = (): Connection =>
    app.get<Connection>(getConnectionToken());

  function countsIn(orgId: Types.ObjectId): Promise<Counts> {
    const count = (model: string): Promise<number> =>
      connection().model(model).countDocuments({ orgId }).exec();
    return TenantContext.runAsSystem('test', async () => ({
      users: await count('User'),
      courses: await count('Course'),
      lessons: await count('Lesson'),
      enrollments: await count('Enrollment'),
    }));
  }

  async function countsFor(slug: string): Promise<Counts> {
    const organization = await TenantContext.runAsSystem('test', () =>
      connection()
        .model<Organization>(Organization.name)
        .findOne({ slug })
        .orFail()
        .lean()
        .exec(),
    );
    return countsIn(organization._id);
  }

  async function login(orgSlug: string, email: string): Promise<string> {
    const res = await gql(app, LOGIN, {
      input: { orgSlug, email, password: SEED_PASSWORD },
    }).expect(200);
    expect(res.body.errors).toBeUndefined();
    return res.body.data.login.accessToken as string;
  }

  it('creates two organizations with a member in every role', async () => {
    const organizations = await seed(app);

    expect(organizations.map(({ slug }) => slug)).toEqual(['acme', 'bluebird']);
    for (const { members } of organizations) {
      expect(new Set(members.map(({ role }) => role))).toEqual(
        new Set([Role.ADMIN, Role.INSTRUCTOR, Role.LEARNER]),
      );
    }
    expect(await countsFor('acme')).toEqual({
      users: 5,
      courses: 2,
      lessons: 5,
      enrollments: 1,
    });
    expect(await countsFor('bluebird')).toEqual({
      users: 5,
      courses: 1,
      lessons: 2,
      enrollments: 1,
    });
  });

  it('replaces its own organizations when run again', async () => {
    await seed(app);
    const before = await countsFor('acme');

    await seed(app);

    expect(await countsFor('acme')).toEqual(before);
    expect(await countsIn(new Types.ObjectId(other.orgId))).toEqual({
      users: 5,
      courses: 1,
      lessons: 0,
      enrollments: 0,
    });
  });

  it('lets a seeded learner log in and see only published courses', async () => {
    await seed(app);
    const token = await login('acme', 'learner@acme.test');

    const res = await gqlAs(app, token, CATALOG).expect(200);

    expect(res.body.data.courses.edges).toEqual([
      {
        node: {
          title: 'JavaScript Basics',
          myEnrollment: { completedLessonIds: [expect.any(String)] },
        },
      },
    ]);
  });

  it('refuses to run against production', async () => {
    const production = await createTestApp({ NODE_ENV: 'production' });
    try {
      await expect(seed(production)).rejects.toThrow(
        'Refusing to seed a production database',
      );
    } finally {
      await production.close();
    }
  });
});
