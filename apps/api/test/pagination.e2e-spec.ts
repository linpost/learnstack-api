import type { INestApplication } from '@nestjs/common';
import type { Response } from 'supertest';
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

const COURSES = `
  query Courses($first: Int, $after: String, $status: CourseStatus) {
    courses(first: $first, after: $after, status: $status) {
      edges { cursor node { id title status } }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const MY_ENROLLMENTS = `
  query MyEnrollments($first: Int, $after: String) {
    myEnrollments(first: $first, after: $after) {
      edges { cursor node { id course { id title } } }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

interface PageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}

interface Page<T> {
  edges: Array<{ cursor: string; node: T }>;
  pageInfo: PageInfo;
}

interface CourseNode {
  id: string;
  title: string;
  status: 'DRAFT' | 'PUBLISHED';
}

interface EnrollmentNode {
  id: string;
  course: { id: string; title: string };
}

function expectError(res: Response, code: string): void {
  expect(res.body.errors).toEqual([
    expect.objectContaining({
      extensions: expect.objectContaining({ code }),
    }),
  ]);
}

describe('pagination', () => {
  let app: INestApplication<App>;
  let a: TestTenant;
  let b: TestTenant;
  const newestFirst: string[] = [];
  const published: string[] = [];
  const drafts: string[] = [];

  beforeAll(async () => {
    app = await createTestApp();
    a = await createTenant(app);
    b = await createTenant(app);
    for (let i = 0; i < 5; i += 1) {
      const id = await createCourse(a, `Course ${i}`);
      newestFirst.unshift(id);
      if (i % 2 === 0) {
        await publish(a, id);
        published.unshift(id);
      } else {
        drafts.unshift(id);
      }
    }
    await createCourse(b, 'Org B course');
  });

  afterAll(async () => {
    await app.close();
  });

  async function createCourse(
    tenant: TestTenant,
    title: string,
  ): Promise<string> {
    const res = await gqlAs(app, tenant.instructor.token, CREATE_COURSE, {
      input: { title, description: '' },
    }).expect(200);
    return (res.body.data.createCourse as { id: string }).id;
  }

  async function publish(tenant: TestTenant, courseId: string): Promise<void> {
    await gqlAs(app, tenant.instructor.token, CREATE_LESSON, {
      input: { courseId, title: 'Lesson', body: 'Body', estimatedMinutes: 5 },
    }).expect(200);
    await gqlAs(app, tenant.instructor.token, PUBLISH_COURSE, {
      id: courseId,
    }).expect(200);
  }

  async function coursesPage(
    token: string,
    variables: object,
  ): Promise<Page<CourseNode>> {
    const res = await gqlAs(app, token, COURSES, variables).expect(200);
    expect(res.body.errors).toBeUndefined();
    return res.body.data.courses as Page<CourseNode>;
  }

  async function allCourses(
    token: string,
    variables: object = {},
  ): Promise<{ ids: string[]; pages: number; last: PageInfo }> {
    const ids: string[] = [];
    let after: string | null = null;
    let pages = 0;
    let last: PageInfo;
    do {
      const page = await coursesPage(token, { ...variables, first: 2, after });
      ids.push(...page.edges.map(edge => edge.node.id));
      last = page.pageInfo;
      after = last.hasNextPage ? last.endCursor : null;
      pages += 1;
    } while (after);
    return { ids, pages, last };
  }

  describe('courses', () => {
    it('pages through every course of the org, newest first', async () => {
      const { ids, pages, last } = await allCourses(a.admin.token);

      expect(pages).toBe(3);
      expect(ids).toEqual(newestFirst);
      expect(last).toEqual({
        hasNextPage: false,
        endCursor: expect.any(String),
      });
    });

    it('returns courses newest first', async () => {
      const page = await coursesPage(a.admin.token, { first: 5 });

      expect(page.edges.map(edge => edge.node.title)).toEqual([
        'Course 4',
        'Course 3',
        'Course 2',
        'Course 1',
        'Course 0',
      ]);
      expect(page.pageInfo.hasNextPage).toBe(false);
    });

    it('treats null first and after as not given', async () => {
      const page = await coursesPage(a.admin.token, {
        first: null,
        after: null,
      });

      expect(page.edges).toHaveLength(5);
      expect(page.pageInfo.hasNextPage).toBe(false);
    });

    it('filters by status for staff', async () => {
      const draftIds = (
        await allCourses(a.instructor.token, { status: 'DRAFT' })
      ).ids;
      const publishedIds = (
        await allCourses(a.instructor.token, { status: 'PUBLISHED' })
      ).ids;

      expect(draftIds).toEqual(drafts);
      expect(publishedIds).toEqual(published);
    });

    it('shows learners only published courses', async () => {
      const { ids } = await allCourses(a.learner.token);

      expect(ids).toEqual(published);
    });

    it('gives a learner asking for drafts an empty page', async () => {
      const page = await coursesPage(a.learner.token, { status: 'DRAFT' });

      expect(page).toEqual({
        edges: [],
        pageInfo: { hasNextPage: false, endCursor: null },
      });
    });

    it("never shows another org's courses", async () => {
      const { ids } = await allCourses(b.admin.token);

      expect(ids).toHaveLength(1);
      expect(ids.some(id => newestFirst.includes(id))).toBe(false);
    });

    it("does not leak another org's courses through its cursor", async () => {
      const page = await coursesPage(a.admin.token, { first: 1 });

      const fromB = await coursesPage(b.admin.token, {
        after: page.pageInfo.endCursor,
      });

      expect(fromB.edges.some(edge => newestFirst.includes(edge.node.id))).toBe(
        false,
      );
    });

    it.each([0, 51, -1])('rejects first: %i', async first => {
      const res = await gqlAs(app, a.admin.token, COURSES, { first }).expect(
        200,
      );

      expectError(res, 'BAD_USER_INPUT');
    });

    it.each([
      'garbage',
      Buffer.from('["not a date","x"]').toString('base64url'),
    ])('rejects the cursor %s', async after => {
      const res = await gqlAs(app, a.admin.token, COURSES, { after }).expect(
        200,
      );

      expectError(res, 'BAD_USER_INPUT');
    });

    it('requires a token', async () => {
      const res = await gqlAs(app, 'not-a-token', COURSES).expect(200);

      expectError(res, 'UNAUTHENTICATED');
    });
  });

  describe('myEnrollments', () => {
    beforeAll(async () => {
      for (const courseId of [...published].reverse()) {
        await gqlAs(app, a.learner.token, ENROLL, { courseId }).expect(200);
      }
    });

    async function enrollmentsPage(
      token: string,
      variables: object,
    ): Promise<Page<EnrollmentNode>> {
      const res = await gqlAs(app, token, MY_ENROLLMENTS, variables).expect(
        200,
      );
      expect(res.body.errors).toBeUndefined();
      return res.body.data.myEnrollments as Page<EnrollmentNode>;
    }

    it("pages through the learner's enrollments, newest first", async () => {
      const first = await enrollmentsPage(a.learner.token, { first: 2 });
      const second = await enrollmentsPage(a.learner.token, {
        first: 2,
        after: first.pageInfo.endCursor,
      });

      expect(first.pageInfo.hasNextPage).toBe(true);
      expect(second.pageInfo.hasNextPage).toBe(false);
      expect(
        [...first.edges, ...second.edges].map(edge => edge.node.course.id),
      ).toEqual(published);
    });

    it('resolves the enrolled course', async () => {
      const page = await enrollmentsPage(a.learner.token, { first: 1 });

      expect(page.edges[0]?.node.course).toEqual({
        id: published[0],
        title: 'Course 4',
      });
    });

    it("does not show another learner's enrollments", async () => {
      const page = await enrollmentsPage(a.otherLearner.token, {});

      expect(page.edges).toEqual([]);
    });

    it("does not show enrollments to another org's learner", async () => {
      const page = await enrollmentsPage(b.learner.token, {});

      expect(page.edges).toEqual([]);
    });

    it('rejects first above the maximum', async () => {
      const res = await gqlAs(app, a.learner.token, MY_ENROLLMENTS, {
        first: 51,
      }).expect(200);

      expectError(res, 'BAD_USER_INPUT');
    });
  });
});
