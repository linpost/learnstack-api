import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { createTestApp } from './support/create-test-app.js';
import { gqlAs } from './support/gql.js';
import { createTenant, type TestTenant } from './support/tenant.fixture.js';

const CREATE_COURSE = `
  mutation CreateCourse($input: CreateCourseInput!) {
    createCourse(input: $input) { id }
  }
`;

const CREATE_LESSON = `
  mutation CreateLesson($input: CreateLessonInput!) {
    createLesson(input: $input) { id }
  }
`;

const PUBLISH_COURSE = `
  mutation PublishCourse($id: ID!) {
    publishCourse(id: $id) { id }
  }
`;

const ENROLL = `
  mutation Enroll($courseId: ID!) {
    enroll(courseId: $courseId) { id }
  }
`;

const CATALOG = `
  query Catalog {
    courses(first: 5) {
      edges {
        node {
          title
          author { name }
          myEnrollment { id }
          lessons {
            title
            myProgress { completed }
          }
        }
      }
    }
  }
`;

const COURSES = 5;
const LESSONS_PER_COURSE = 3;

describe('database queries per GraphQL operation', () => {
  let app: INestApplication<App>;
  let tenant: TestTenant;

  beforeAll(async () => {
    app = await createTestApp();
    tenant = await createTenant(app);
    for (let c = 0; c < COURSES; c += 1) {
      await seedPublishedCourse(`Course ${c}`);
    }
  });

  afterAll(async () => {
    await app.close();
  });

  async function mutate<T>(
    token: string,
    query: string,
    variables: object,
  ): Promise<T> {
    const res = await gqlAs(app, token, query, variables).expect(200);
    expect(res.body.errors).toBeUndefined();
    return res.body.data as T;
  }

  async function seedPublishedCourse(title: string): Promise<void> {
    const { token } = tenant.instructor;
    const { createCourse } = await mutate<{ createCourse: { id: string } }>(
      token,
      CREATE_COURSE,
      { input: { title, description: '' } },
    );
    const courseId = createCourse.id;
    for (let l = 0; l < LESSONS_PER_COURSE; l += 1) {
      await mutate(token, CREATE_LESSON, {
        input: {
          courseId,
          title: `Lesson ${l}`,
          body: 'Body',
          estimatedMinutes: 5,
        },
      });
    }
    await mutate(token, PUBLISH_COURSE, { id: courseId });
    await mutate(tenant.learner.token, ENROLL, { courseId });
  }

  it('reports the query count in the response extensions', async () => {
    const res = await gqlAs(app, tenant.learner.token, '{ me { id } }').expect(
      200,
    );

    expect(res.body.extensions).toEqual({ dbQueries: expect.any(Number) });
  });

  it('counts only the queries of its own request', async () => {
    const [first, second] = await Promise.all([
      gqlAs(app, tenant.learner.token, CATALOG).expect(200),
      gqlAs(app, tenant.learner.token, CATALOG).expect(200),
    ]);

    expect(first.body.extensions.dbQueries).toBe(
      second.body.extensions.dbQueries,
    );
  });

  it('records the catalog query before DataLoaders', async () => {
    const res = await gqlAs(app, tenant.learner.token, CATALOG).expect(200);

    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.courses.edges).toHaveLength(COURSES);
    expect(res.body.extensions.dbQueries).toBe(
      1 + COURSES * 3 + COURSES * LESSONS_PER_COURSE,
    );
  });
});
