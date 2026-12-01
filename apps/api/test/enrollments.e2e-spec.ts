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
    enroll(courseId: $courseId) {
      id
      enrolledAt
      lastActivityAt
      completedLessonIds
      course { id }
    }
  }
`;

const COMPLETE_LESSON = `
  mutation CompleteLesson($lessonId: ID!) {
    completeLesson(lessonId: $lessonId) {
      id
      lastActivityAt
      completedLessonIds
    }
  }
`;

const PROGRESS = `
  query Progress($courseId: ID!) {
    course(id: $courseId) {
      myEnrollment { id completedLessonIds }
      lessons {
        id
        myProgress { completed }
      }
    }
  }
`;

interface EnrollmentResult {
  id: string;
  enrolledAt: string;
  lastActivityAt: string;
  completedLessonIds: string[];
  course?: { id: string };
}

interface CourseFixture {
  courseId: string;
  lessonIds: [string, string];
}

function expectError(res: Response, code: string): void {
  expect(res.body.errors).toEqual([
    expect.objectContaining({
      extensions: expect.objectContaining({ code }),
    }),
  ]);
}

describe('enrollments', () => {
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

  async function data<T>(
    token: string,
    query: string,
    variables: object,
  ): Promise<T> {
    const res = await gqlAs(app, token, query, variables).expect(200);
    expect(res.body.errors).toBeUndefined();
    return res.body.data as T;
  }

  async function courseWithLessons(
    tenant: TestTenant,
    { publish }: { publish: boolean },
  ): Promise<CourseFixture> {
    const token = tenant.instructor.token;
    const { createCourse } = await data<{ createCourse: { id: string } }>(
      token,
      CREATE_COURSE,
      { input: { title: 'Intro to GraphQL' } },
    );
    const lessonIds: string[] = [];
    for (const title of ['Queries', 'Mutations']) {
      const { createLesson } = await data<{ createLesson: { id: string } }>(
        token,
        CREATE_LESSON,
        {
          input: {
            courseId: createCourse.id,
            title,
            body: '# Notes',
            estimatedMinutes: 10,
          },
        },
      );
      lessonIds.push(createLesson.id);
    }
    if (publish) {
      await data(token, PUBLISH_COURSE, { id: createCourse.id });
    }
    return {
      courseId: createCourse.id,
      lessonIds: lessonIds as [string, string],
    };
  }

  async function enroll(
    token: string,
    courseId: string,
  ): Promise<EnrollmentResult> {
    const { enroll } = await data<{ enroll: EnrollmentResult }>(token, ENROLL, {
      courseId,
    });
    return enroll;
  }

  async function complete(
    token: string,
    lessonId: string,
  ): Promise<EnrollmentResult> {
    const { completeLesson } = await data<{
      completeLesson: EnrollmentResult;
    }>(token, COMPLETE_LESSON, { lessonId });
    return completeLesson;
  }

  it('enrolls a learner once, however often they ask', async () => {
    const { courseId } = await courseWithLessons(a, { publish: true });

    const first = await enroll(a.learner.token, courseId);
    const again = await enroll(a.learner.token, courseId);

    expect(first).toMatchObject({
      completedLessonIds: [],
      course: { id: courseId },
    });
    expect(again.id).toBe(first.id);
    expect(again.enrolledAt).toBe(first.enrolledAt);
  });

  it('enrolls only learners, and only in published courses', async () => {
    const draft = await courseWithLessons(a, { publish: false });
    const published = await courseWithLessons(a, { publish: true });

    const inDraft = await gqlAs(app, a.learner.token, ENROLL, {
      courseId: draft.courseId,
    }).expect(200);
    expectError(inDraft, 'NOT_FOUND');

    const byInstructor = await gqlAs(app, a.otherInstructor.token, ENROLL, {
      courseId: published.courseId,
    }).expect(200);
    expectError(byInstructor, 'FORBIDDEN');
  });

  it('records each completed lesson once', async () => {
    const { courseId, lessonIds } = await courseWithLessons(a, {
      publish: true,
    });
    const enrollment = await enroll(a.learner.token, courseId);

    const first = await complete(a.learner.token, lessonIds[0]);
    const again = await complete(a.learner.token, lessonIds[0]);

    expect(first.completedLessonIds).toEqual([lessonIds[0]]);
    expect(again.completedLessonIds).toEqual([lessonIds[0]]);
    expect(again.id).toBe(enrollment.id);
    expect(Date.parse(again.lastActivityAt)).toBeGreaterThanOrEqual(
      Date.parse(enrollment.lastActivityAt),
    );
  });

  it('requires an enrollment before completing a lesson', async () => {
    const { lessonIds } = await courseWithLessons(a, { publish: true });

    const res = await gqlAs(app, a.learner.token, COMPLETE_LESSON, {
      lessonId: lessonIds[0],
    }).expect(200);

    expectError(res, 'BAD_USER_INPUT');
  });

  it('reports progress per lesson for the caller', async () => {
    const { courseId, lessonIds } = await courseWithLessons(a, {
      publish: true,
    });
    const progress = async (): Promise<unknown> =>
      (await data<{ course: unknown }>(a.learner.token, PROGRESS, { courseId }))
        .course;

    expect(await progress()).toEqual({
      myEnrollment: null,
      lessons: [
        { id: lessonIds[0], myProgress: null },
        { id: lessonIds[1], myProgress: null },
      ],
    });

    const enrollment = await enroll(a.learner.token, courseId);
    await complete(a.learner.token, lessonIds[0]);

    expect(await progress()).toEqual({
      myEnrollment: { id: enrollment.id, completedLessonIds: [lessonIds[0]] },
      lessons: [
        { id: lessonIds[0], myProgress: { completed: true } },
        { id: lessonIds[1], myProgress: { completed: false } },
      ],
    });
  });

  it("keeps each learner's enrollment to themselves", async () => {
    const { courseId } = await courseWithLessons(a, { publish: true });
    await enroll(a.learner.token, courseId);

    const other = await data<{ course: { myEnrollment: unknown } }>(
      a.otherLearner.token,
      PROGRESS,
      { courseId },
    );

    expect(other.course.myEnrollment).toBeNull();
  });

  it("answers another org's course and lessons with NOT_FOUND", async () => {
    const { courseId, lessonIds } = await courseWithLessons(a, {
      publish: true,
    });
    const enrollment = await enroll(a.learner.token, courseId);

    const enrollAttempt = await gqlAs(app, b.learner.token, ENROLL, {
      courseId,
    }).expect(200);
    expectError(enrollAttempt, 'NOT_FOUND');

    const completeAttempt = await gqlAs(app, b.learner.token, COMPLETE_LESSON, {
      lessonId: lessonIds[0],
    }).expect(200);
    expectError(completeAttempt, 'NOT_FOUND');

    const own = await data<{ course: { myEnrollment: unknown } }>(
      a.learner.token,
      PROGRESS,
      { courseId },
    );
    expect(own.course.myEnrollment).toEqual({
      id: enrollment.id,
      completedLessonIds: [],
    });
  });
});
