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
            quiz { id }
          }
        }
      }
    }
  }
`;

const COURSES = 5;
const LESSONS_PER_COURSE = 3;
const CATALOG_QUERIES = 5;

interface CatalogBody {
  data: {
    courses: {
      edges: Array<{ node: { myEnrollment: { id: string } | null } }>;
    };
  };
}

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

    expect([
      first.body.extensions.dbQueries,
      second.body.extensions.dbQueries,
    ]).toEqual([CATALOG_QUERIES, CATALOG_QUERIES]);
  });

  it('batches the catalog query into one query per collection', async () => {
    const res = await gqlAs(app, tenant.learner.token, CATALOG).expect(200);

    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.courses.edges).toHaveLength(COURSES);
    expect(res.body.extensions.dbQueries).toBe(CATALOG_QUERIES);
  });

  it('costs the same for one course as for a full page', async () => {
    const res = await gqlAs(
      app,
      tenant.learner.token,
      CATALOG.replace('first: 5', 'first: 1'),
    ).expect(200);

    expect(res.body.data.courses.edges).toHaveLength(1);
    expect(res.body.extensions.dbQueries).toBe(CATALOG_QUERIES);
  });

  it('keeps each request its own loaders', async () => {
    const [enrolled, notEnrolled] = await Promise.all([
      gqlAs(app, tenant.learner.token, CATALOG).expect(200),
      gqlAs(app, tenant.otherLearner.token, CATALOG).expect(200),
    ]);

    const enrollmentsOf = (body: CatalogBody): unknown[] =>
      body.data.courses.edges.map(edge => edge.node.myEnrollment);
    expect(enrollmentsOf(enrolled.body as CatalogBody)).not.toContain(null);
    expect(enrollmentsOf(notEnrolled.body as CatalogBody)).toEqual(
      Array(COURSES).fill(null),
    );
  });
});
