import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import type { Response } from 'supertest';
import { createTestApp } from './support/create-test-app.js';
import { gqlAs } from './support/gql.js';
import { createTenant, type TestTenant } from './support/tenant.fixture.js';

const CREATE_COURSE = `
  mutation CreateCourse($input: CreateCourseInput!) {
    createCourse(input: $input) {
      id
      title
      description
      status
      author { id }
    }
  }
`;

const UPDATE_COURSE = `
  mutation UpdateCourse($id: ID!, $input: UpdateCourseInput!) {
    updateCourse(id: $id, input: $input) {
      id
      title
      description
    }
  }
`;

const COURSE = `
  query Course($id: ID!) {
    course(id: $id) {
      id
      title
      status
    }
  }
`;

interface CourseResult {
  id: string;
  title: string;
  description: string;
  status: string;
  author: { id: string };
}

function expectError(res: Response, code: string): void {
  expect(res.body.errors).toEqual([
    expect.objectContaining({
      extensions: expect.objectContaining({ code }),
    }),
  ]);
}

describe('courses', () => {
  let app: INestApplication<App>;
  let a: TestTenant;
  let b: TestTenant;

  beforeAll(async () => {
    app = await createTestApp();
    a = await createTenant(app);
    b = await createTenant(app);
  });

  afterAll(async () => {
    await app.close();
  });

  async function createCourse(token: string): Promise<CourseResult> {
    const res = await gqlAs(app, token, CREATE_COURSE, {
      input: {
        title: 'Intro to GraphQL',
        description: 'Queries, mutations and resolvers',
      },
    }).expect(200);
    expect(res.body.errors).toBeUndefined();
    return res.body.data.createCourse as CourseResult;
  }

  function updateCourse(
    token: string,
    id: string,
    input: object,
  ): Promise<Response> {
    return gqlAs(app, token, UPDATE_COURSE, { id, input }).expect(200);
  }

  function readCourse(token: string, id: string): Promise<Response> {
    return gqlAs(app, token, COURSE, { id }).expect(200);
  }

  it('creates a draft authored by the instructor', async () => {
    const course = await createCourse(a.instructor.token);

    expect(course).toMatchObject({
      title: 'Intro to GraphQL',
      status: 'DRAFT',
      author: { id: a.instructor.id },
    });
  });

  it('forbids learners from creating courses', async () => {
    const res = await gqlAs(app, a.learner.token, CREATE_COURSE, {
      input: { title: 'Not allowed' },
    }).expect(200);

    expect(res.body.data).toBeNull();
    expectError(res, 'FORBIDDEN');
  });

  it('lets the author update only the fields sent', async () => {
    const course = await createCourse(a.instructor.token);

    const res = await updateCourse(a.instructor.token, course.id, {
      title: 'GraphQL in depth',
    });

    expect(res.body.data.updateCourse).toEqual({
      id: course.id,
      title: 'GraphQL in depth',
      description: 'Queries, mutations and resolvers',
    });
  });

  it('forbids other instructors from editing, but not admins', async () => {
    const course = await createCourse(a.instructor.token);

    const byOtherInstructor = await updateCourse(
      a.otherInstructor.token,
      course.id,
      { title: 'Hijacked' },
    );
    expectError(byOtherInstructor, 'FORBIDDEN');

    const byAdmin = await updateCourse(a.admin.token, course.id, {
      title: 'Edited by admin',
    });
    expect(byAdmin.body.data.updateCourse.title).toBe('Edited by admin');
  });

  it('hides drafts from learners but not from other instructors', async () => {
    const course = await createCourse(a.instructor.token);

    expectError(await readCourse(a.learner.token, course.id), 'NOT_FOUND');

    const byOtherInstructor = await readCourse(
      a.otherInstructor.token,
      course.id,
    );
    expect(byOtherInstructor.body.data.course).toMatchObject({
      id: course.id,
      status: 'DRAFT',
    });
  });

  it("answers another org's course with NOT_FOUND, never FORBIDDEN", async () => {
    const course = await createCourse(a.instructor.token);

    const read = await readCourse(b.admin.token, course.id);
    expect(read.body.data.course).toBeNull();
    expectError(read, 'NOT_FOUND');

    const update = await updateCourse(b.admin.token, course.id, {
      title: 'Cross-tenant edit',
    });
    expectError(update, 'NOT_FOUND');

    const unchanged = await readCourse(a.instructor.token, course.id);
    expect(unchanged.body.data.course.title).toBe('Intro to GraphQL');
  });

  it('rejects a malformed id', async () => {
    expectError(await readCourse(a.instructor.token, 'nope'), 'BAD_USER_INPUT');
  });

  it('rejects a title that is too short', async () => {
    const res = await gqlAs(app, a.instructor.token, CREATE_COURSE, {
      input: { title: 'ab' },
    }).expect(200);

    expectError(res, 'BAD_USER_INPUT');
  });
});
