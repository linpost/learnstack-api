import type { INestApplication } from '@nestjs/common';
import { Types } from 'mongoose';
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
    createLesson(input: $input) { id title version }
  }
`;

const UPDATE_LESSON = `
  mutation UpdateLesson($id: ID!, $input: UpdateLessonInput!) {
    updateLesson(id: $id, input: $input) { id title version }
  }
`;

const REORDER_LESSONS = `
  mutation ReorderLessons($input: ReorderLessonsInput!) {
    reorderLessons(input: $input) { id lessons { id } }
  }
`;

const PUBLISH_COURSE = `
  mutation PublishCourse($id: ID!) {
    publishCourse(id: $id) { id status }
  }
`;

const COURSE_WITH_LESSONS = `
  query CourseWithLessons($id: ID!) {
    course(id: $id) {
      id
      status
      lessons { id title version }
    }
  }
`;

const LESSON = `
  query Lesson($id: ID!) {
    lesson(id: $id) { id title course { id } }
  }
`;

interface LessonSummary {
  id: string;
  title: string;
  version: number;
}

function expectError(res: Response, code: string): void {
  expect(res.body.errors).toEqual([
    expect.objectContaining({
      extensions: expect.objectContaining({ code }),
    }),
  ]);
}

describe('lessons', () => {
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

  async function createCourse(token: string): Promise<string> {
    const res = await gqlAs(app, token, CREATE_COURSE, {
      input: { title: 'Intro to GraphQL' },
    }).expect(200);
    expect(res.body.errors).toBeUndefined();
    return res.body.data.createCourse.id as string;
  }

  async function createLesson(
    token: string,
    courseId: string,
    title: string,
  ): Promise<string> {
    const res = await gqlAs(app, token, CREATE_LESSON, {
      input: { courseId, title, body: '# Notes', estimatedMinutes: 10 },
    }).expect(200);
    expect(res.body.errors).toBeUndefined();
    return res.body.data.createLesson.id as string;
  }

  async function courseWithLessons(
    token: string,
    courseId: string,
  ): Promise<Response> {
    return gqlAs(app, token, COURSE_WITH_LESSONS, { id: courseId }).expect(200);
  }

  async function lessonTitles(courseId: string): Promise<string[]> {
    const res = await courseWithLessons(a.instructor.token, courseId);
    const lessons = res.body.data.course.lessons as LessonSummary[];
    return lessons.map(lesson => lesson.title);
  }

  function reorder(
    token: string,
    courseId: string,
    lessonIds: string[],
  ): Promise<Response> {
    return gqlAs(app, token, REORDER_LESSONS, {
      input: { courseId, lessonIds },
    }).expect(200);
  }

  it('lists lessons in creation order, each at version 1', async () => {
    const courseId = await createCourse(a.instructor.token);
    for (const title of ['Queries', 'Mutations', 'Resolvers']) {
      await createLesson(a.instructor.token, courseId, title);
    }

    const res = await courseWithLessons(a.instructor.token, courseId);

    expect(res.body.data.course.lessons).toEqual([
      expect.objectContaining({ title: 'Queries', version: 1 }),
      expect.objectContaining({ title: 'Mutations', version: 1 }),
      expect.objectContaining({ title: 'Resolvers', version: 1 }),
    ]);
  });

  it('bumps the version on every edit and enforces course ownership', async () => {
    const courseId = await createCourse(a.instructor.token);
    const lessonId = await createLesson(a.instructor.token, courseId, 'Draft');

    const byAuthor = await gqlAs(app, a.instructor.token, UPDATE_LESSON, {
      id: lessonId,
      input: { title: 'Final' },
    }).expect(200);
    expect(byAuthor.body.data.updateLesson).toEqual({
      id: lessonId,
      title: 'Final',
      version: 2,
    });

    for (const token of [a.otherInstructor.token, a.learner.token]) {
      const res = await gqlAs(app, token, UPDATE_LESSON, {
        id: lessonId,
        input: { title: 'Hijacked' },
      }).expect(200);
      expectError(res, 'FORBIDDEN');
    }
  });

  it('reorders lessons, accepting only the exact set', async () => {
    const courseId = await createCourse(a.instructor.token);
    const ids: string[] = [];
    for (const title of ['One', 'Two', 'Three']) {
      ids.push(await createLesson(a.instructor.token, courseId, title));
    }
    const otherCourseId = await createCourse(a.instructor.token);
    const foreignLesson = await createLesson(
      a.instructor.token,
      otherCourseId,
      'Elsewhere',
    );
    const reversed = [...ids].reverse();

    const ok = await reorder(a.instructor.token, courseId, reversed);
    expect(ok.body.data.reorderLessons.lessons).toEqual(
      reversed.map(id => ({ id })),
    );

    const invalidOrders = [
      reversed.slice(1),
      [reversed[0], reversed[0], reversed[1]],
      [...reversed.slice(1), foreignLesson],
    ];
    for (const lessonIds of invalidOrders) {
      const res = await reorder(
        a.instructor.token,
        courseId,
        lessonIds as string[],
      );
      expectError(res, 'BAD_USER_INPUT');
    }
    expect(await lessonTitles(courseId)).toEqual(['Three', 'Two', 'One']);
  });

  it('publishes only courses with lessons, then shows them to learners', async () => {
    const emptyCourseId = await createCourse(a.instructor.token);
    const empty = await gqlAs(app, a.instructor.token, PUBLISH_COURSE, {
      id: emptyCourseId,
    }).expect(200);
    expectError(empty, 'BAD_USER_INPUT');

    const courseId = await createCourse(a.instructor.token);
    const lessonId = await createLesson(a.instructor.token, courseId, 'Intro');
    expectError(
      await courseWithLessons(a.learner.token, courseId),
      'NOT_FOUND',
    );
    expectError(
      await gqlAs(app, a.learner.token, LESSON, { id: lessonId }).expect(200),
      'NOT_FOUND',
    );

    const published = await gqlAs(app, a.instructor.token, PUBLISH_COURSE, {
      id: courseId,
    }).expect(200);
    expect(published.body.data.publishCourse.status).toBe('PUBLISHED');

    const course = await courseWithLessons(a.learner.token, courseId);
    expect(course.body.data.course.lessons).toEqual([
      expect.objectContaining({ id: lessonId }),
    ]);
    const lesson = await gqlAs(app, a.learner.token, LESSON, {
      id: lessonId,
    }).expect(200);
    expect(lesson.body.data.lesson).toEqual({
      id: lessonId,
      title: 'Intro',
      course: { id: courseId },
    });
  });

  it("answers another org's lessons with NOT_FOUND and changes nothing", async () => {
    const courseId = await createCourse(a.instructor.token);
    const lessonId = await createLesson(a.instructor.token, courseId, 'Intro');
    const intruder = b.admin.token;

    const attempts: Array<[string, object]> = [
      [LESSON, { id: lessonId }],
      [
        CREATE_LESSON,
        {
          input: {
            courseId,
            title: 'Injected',
            body: 'x',
            estimatedMinutes: 5,
          },
        },
      ],
      [UPDATE_LESSON, { id: lessonId, input: { title: 'Hijacked' } }],
      [REORDER_LESSONS, { input: { courseId, lessonIds: [lessonId] } }],
      [PUBLISH_COURSE, { id: courseId }],
    ];
    for (const [query, variables] of attempts) {
      const res = await gqlAs(app, intruder, query, variables).expect(200);
      expectError(res, 'NOT_FOUND');
    }

    const res = await courseWithLessons(a.instructor.token, courseId);
    expect(res.body.data.course).toEqual({
      id: courseId,
      status: 'DRAFT',
      lessons: [{ id: lessonId, title: 'Intro', version: 1 }],
    });
  });

  it('rejects a lesson for a course id that does not exist', async () => {
    const res = await gqlAs(app, a.instructor.token, CREATE_LESSON, {
      input: {
        courseId: new Types.ObjectId().toHexString(),
        title: 'Orphan',
        body: 'x',
        estimatedMinutes: 5,
      },
    }).expect(200);
    expectError(res, 'NOT_FOUND');
  });
});
