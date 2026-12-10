import type { INestApplication } from '@nestjs/common';
import type { Response } from 'supertest';
import type { App } from 'supertest/types.js';
import type { MockInstance } from 'vitest';
import { LlmProvider } from '~/platform/llm/llm-provider.js';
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

const UPDATE_LESSON = `
  mutation UpdateLesson($id: ID!, $input: UpdateLessonInput!) {
    updateLesson(id: $id, input: $input) { id version }
  }
`;

const PUBLISH_COURSE = `
  mutation PublishCourse($id: ID!) {
    publishCourse(id: $id) { id }
  }
`;

const GENERATE_QUIZ = `
  mutation GenerateQuiz($lessonId: ID!) {
    generateQuiz(lessonId: $lessonId) {
      id
      lessonVersion
      promptVersion
      model
      generatedAt
      questions { prompt options answerIndex explanation }
    }
  }
`;

const LESSON_QUIZ = `
  query LessonQuiz($id: ID!) {
    lesson(id: $id) { id quiz { id lessonVersion } }
  }
`;

interface GeneratedQuiz {
  id: string;
  lessonVersion: number;
  promptVersion: string;
  model: string;
  questions: Array<{ options: string[]; answerIndex: number }>;
}

function expectError(res: Response, code: string): void {
  expect(res.body.errors).toEqual([
    expect.objectContaining({
      extensions: expect.objectContaining({ code }),
    }),
  ]);
}

describe('quizzes', () => {
  let app: INestApplication<App>;
  let a: TestTenant;
  let b: TestTenant;
  let generateStructured: MockInstance<LlmProvider['generateStructured']>;

  beforeAll(async () => {
    app = await createTestApp();
    a = await createTenant(app);
    b = await createTenant(app);
  });

  beforeEach(() => {
    generateStructured = vi.spyOn(app.get(LlmProvider), 'generateStructured');
  });

  afterEach(() => {
    vi.restoreAllMocks();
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

  async function publishedLesson(tenant: TestTenant): Promise<string> {
    const { token } = tenant.instructor;
    const { createCourse } = await mutate<{ createCourse: { id: string } }>(
      token,
      CREATE_COURSE,
      { input: { title: 'Course', description: '' } },
    );
    const { createLesson } = await mutate<{ createLesson: { id: string } }>(
      token,
      CREATE_LESSON,
      {
        input: {
          courseId: createCourse.id,
          title: 'Closures',
          body: 'A closure is a function that remembers its scope.',
          estimatedMinutes: 5,
        },
      },
    );
    await mutate(token, PUBLISH_COURSE, { id: createCourse.id });
    return createLesson.id;
  }

  async function generateQuiz(
    token: string,
    lessonId: string,
  ): Promise<GeneratedQuiz> {
    const data = await mutate<{ generateQuiz: GeneratedQuiz }>(
      token,
      GENERATE_QUIZ,
      { lessonId },
    );
    return data.generateQuiz;
  }

  it('generates a validated quiz for the lesson', async () => {
    const lessonId = await publishedLesson(a);

    const quiz = await generateQuiz(a.instructor.token, lessonId);

    expect(quiz).toMatchObject({
      lessonVersion: 1,
      promptVersion: 'quiz.v1',
      model: 'mock-1',
    });
    expect(quiz.questions).toHaveLength(3);
    for (const question of quiz.questions) {
      expect(question.options).toHaveLength(4);
      expect(question.answerIndex).toBeGreaterThanOrEqual(0);
      expect(question.answerIndex).toBeLessThan(4);
    }
    expect(generateStructured).toHaveBeenCalledOnce();
  });

  it('returns the cached quiz without calling the model while the lesson is unchanged', async () => {
    const lessonId = await publishedLesson(a);
    const first = await generateQuiz(a.instructor.token, lessonId);
    generateStructured.mockClear();

    const second = await generateQuiz(a.admin.token, lessonId);

    expect(second).toEqual(first);
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it('regenerates the quiz in place after the lesson changes', async () => {
    const lessonId = await publishedLesson(a);
    const first = await generateQuiz(a.instructor.token, lessonId);
    await mutate(a.instructor.token, UPDATE_LESSON, {
      id: lessonId,
      input: { body: 'Closures capture variables, not values.' },
    });
    generateStructured.mockClear();

    const second = await generateQuiz(a.instructor.token, lessonId);

    expect(second).toMatchObject({ id: first.id, lessonVersion: 2 });
    expect(generateStructured).toHaveBeenCalledOnce();
  });

  it('lets anyone who can see the lesson read its quiz', async () => {
    const lessonId = await publishedLesson(a);
    const quiz = await generateQuiz(a.instructor.token, lessonId);

    const res = await gqlAs(app, a.learner.token, LESSON_QUIZ, {
      id: lessonId,
    }).expect(200);

    expect(res.body.data.lesson.quiz).toEqual({
      id: quiz.id,
      lessonVersion: 1,
    });
  });

  it('returns a null quiz for a lesson without one', async () => {
    const lessonId = await publishedLesson(a);

    const res = await gqlAs(app, a.learner.token, LESSON_QUIZ, {
      id: lessonId,
    }).expect(200);

    expect(res.body.data.lesson.quiz).toBeNull();
  });

  it('rejects invalid model output after one retry and saves nothing', async () => {
    const lessonId = await publishedLesson(a);
    generateStructured.mockResolvedValue({
      data: { questions: [{ prompt: 'Only one question' }] },
      usage: { inputTokens: 1, outputTokens: 1 },
    });

    const res = await gqlAs(app, a.instructor.token, GENERATE_QUIZ, {
      lessonId,
    }).expect(200);

    expectError(res, 'LLM_INVALID_OUTPUT');
    expect(generateStructured).toHaveBeenCalledTimes(2);
    const read = await gqlAs(app, a.instructor.token, LESSON_QUIZ, {
      id: lessonId,
    }).expect(200);
    expect(read.body.data.lesson.quiz).toBeNull();
  });

  it('forbids learners from generating a quiz', async () => {
    const lessonId = await publishedLesson(a);

    const res = await gqlAs(app, a.learner.token, GENERATE_QUIZ, {
      lessonId,
    }).expect(200);

    expectError(res, 'FORBIDDEN');
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("forbids an instructor from generating a quiz for another author's lesson", async () => {
    const lessonId = await publishedLesson(a);

    const res = await gqlAs(app, a.otherInstructor.token, GENERATE_QUIZ, {
      lessonId,
    }).expect(200);

    expectError(res, 'FORBIDDEN');
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND for another org's lesson and does not read its quiz", async () => {
    const lessonId = await publishedLesson(a);
    await generateQuiz(a.instructor.token, lessonId);
    generateStructured.mockClear();

    const generated = await gqlAs(app, b.admin.token, GENERATE_QUIZ, {
      lessonId,
    }).expect(200);
    const read = await gqlAs(app, b.admin.token, LESSON_QUIZ, {
      id: lessonId,
    }).expect(200);

    expectError(generated, 'NOT_FOUND');
    expectError(read, 'NOT_FOUND');
    expect(generateStructured).not.toHaveBeenCalled();
  });
});
