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

const COMPLETE_LESSON = `
  mutation CompleteLesson($lessonId: ID!) {
    completeLesson(lessonId: $lessonId) { id }
  }
`;

const STATS = `
  query Stats($id: ID!) {
    course(id: $id) {
      stats { enrolledCount completionRate }
    }
  }
`;

interface PublishedCourse {
  courseId: string;
  lessonIds: [string, string];
}

interface Stats {
  enrolledCount: number;
  completionRate: number;
}

describe('course stats', () => {
  let app: INestApplication<App>;
  let a: TestTenant;

  beforeAll(async () => {
    app = await createTestApp();
    a = await createTenant(app);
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

  async function publishedCourse(): Promise<PublishedCourse> {
    const token = a.instructor.token;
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
    await data(token, PUBLISH_COURSE, { id: createCourse.id });
    return {
      courseId: createCourse.id,
      lessonIds: lessonIds as [string, string],
    };
  }

  async function statsOf(token: string, courseId: string): Promise<Stats> {
    const { course } = await data<{ course: { stats: Stats } }>(token, STATS, {
      id: courseId,
    });
    return course.stats;
  }

  it('starts at zero and follows enrollments and completions', async () => {
    const { courseId, lessonIds } = await publishedCourse();

    expect(await statsOf(a.instructor.token, courseId)).toEqual({
      enrolledCount: 0,
      completionRate: 0,
    });

    await data(a.learner.token, ENROLL, { courseId });
    await data(a.learner.token, COMPLETE_LESSON, { lessonId: lessonIds[0] });
    expect(await statsOf(a.instructor.token, courseId)).toEqual({
      enrolledCount: 1,
      completionRate: 0.5,
    });

    await data(a.otherLearner.token, ENROLL, { courseId });
    expect(await statsOf(a.instructor.token, courseId)).toEqual({
      enrolledCount: 2,
      completionRate: 0.25,
    });
  });

  it('counts only enrollments in the course itself', async () => {
    const course = await publishedCourse();
    const otherCourse = await publishedCourse();
    await data(a.learner.token, ENROLL, { courseId: course.courseId });

    await data(a.otherLearner.token, ENROLL, {
      courseId: otherCourse.courseId,
    });

    expect(await statsOf(a.instructor.token, course.courseId)).toEqual({
      enrolledCount: 1,
      completionRate: 0,
    });
  });

  it('is visible to learners who can see the course', async () => {
    const { courseId } = await publishedCourse();
    await data(a.learner.token, ENROLL, { courseId });

    expect(await statsOf(a.otherLearner.token, courseId)).toEqual({
      enrolledCount: 1,
      completionRate: 0,
    });
  });
});
