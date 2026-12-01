import type { INestApplication } from '@nestjs/common';
import { Types } from 'mongoose';
import {
  createServer,
  request as httpRequest,
  type RequestListener,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import type { App } from 'supertest/types.js';
import { MAX_QUESTION_LENGTH } from '~/features/tutor/ask-tutor.query.js';
import { HISTORY_MESSAGES } from '~/features/tutor/tutor.service.js';
import { LlmProvider } from '~/platform/llm/llm-provider.js';
import { LlmProviderError } from '~/platform/llm/llm-provider.error.js';
import type { LlmMessage, LlmStreamEvent } from '~/platform/llm/llm.types.js';
import { createTestApp } from './support/create-test-app.js';
import { gqlAs } from './support/gql.js';
import { getSse, type SseResponse } from './support/sse.js';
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

interface LessonSeed {
  title: string;
  body: string;
}

interface SeededCourse {
  courseId: string;
  lessonIds: string[];
}

const CLOSURES: LessonSeed = {
  title: 'Closures',
  body: 'A closure keeps access to its outer scope.',
};
const SCOPE_CHAINS: LessonSeed = {
  title: 'Scope chains',
  body: 'Each function looks up variables through the scope chain.',
};
const HOISTING: LessonSeed = {
  title: 'Hoisting',
  body: 'Only org B knows that hoisting moves declarations up.',
};

describe('tutor stream', () => {
  let app: INestApplication<App>;
  let a: TestTenant;
  let b: TestTenant;
  let published: SeededCourse;
  let draft: SeededCourse;
  let otherOrg: SeededCourse;
  let publishedLesson: string;
  let draftLesson: string;

  beforeAll(async () => {
    app = await createTestApp({ TUTOR_RATE_LIMIT_PER_MINUTE: 1000 });
    a = await createTenant(app);
    b = await createTenant(app);
    published = await createCourse(a, [CLOSURES, SCOPE_CHAINS], {
      publish: true,
    });
    draft = await createCourse(a, [CLOSURES], { publish: false });
    otherOrg = await createCourse(b, [HOISTING], { publish: true });
    [publishedLesson = ''] = published.lessonIds;
    [draftLesson = ''] = draft.lessonIds;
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

  async function createCourse(
    tenant: TestTenant,
    lessons: LessonSeed[],
    { publish }: { publish: boolean },
  ): Promise<SeededCourse> {
    const { token } = tenant.instructor;
    const { createCourse } = await mutate<{ createCourse: { id: string } }>(
      token,
      CREATE_COURSE,
      { input: { title: 'JavaScript scope', description: '' } },
    );
    const lessonIds: string[] = [];
    for (const lesson of lessons) {
      const { createLesson } = await mutate<{ createLesson: { id: string } }>(
        token,
        CREATE_LESSON,
        {
          input: { courseId: createCourse.id, estimatedMinutes: 5, ...lesson },
        },
      );
      lessonIds.push(createLesson.id);
    }
    if (publish) {
      await mutate(token, PUBLISH_COURSE, { id: createCourse.id });
    }
    return { courseId: createCourse.id, lessonIds };
  }

  const ask = (
    lessonId: string,
    q: string,
    token?: string,
  ): Promise<SseResponse> =>
    getSse(app, `/lessons/${lessonId}/tutor?q=${encodeURIComponent(q)}`, token);

  const answerText = (res: SseResponse): string =>
    res.events
      .filter(event => event.event === 'token')
      .map(event => (event.data as { text: string }).text)
      .join('');

  it('streams a tool call, its result, the answer, then done', async () => {
    const res = await ask(
      publishedLesson,
      'What is a closure?',
      a.learner.token,
    );

    expect(res.status).toBe(200);
    expect(res.contentType).toMatch(/^text\/event-stream/);
    const [toolCall, toolResult, ...rest] = res.events;
    expect(toolCall).toEqual({
      id: '1',
      event: 'tool_call',
      data: { id: 'mock-call-1', name: 'get_lesson_content', arguments: {} },
    });
    expect(toolResult).toEqual({
      id: '2',
      event: 'tool_result',
      data: { id: 'mock-call-1', name: 'get_lesson_content', ok: true },
    });
    expect(rest.slice(0, -1).every(event => event.event === 'token')).toBe(
      true,
    );
    expect(rest.at(-1)).toEqual({
      id: String(res.events.length),
      event: 'done',
      data: {
        sessionId: expect.stringMatching(/^[0-9a-f]{24}$/),
        usage: {
          inputTokens: expect.any(Number),
          outputTokens: expect.any(Number),
        },
      },
    });
    expect(answerText(res)).toMatch(/^Here is what I found:/);
    expect(answerText(res)).toContain('A closure keeps access');
  });

  it('lets staff use the tutor on a draft lesson', async () => {
    const res = await ask(draftLesson, 'Preview', a.instructor.token);

    expect(res.status).toBe(200);
    expect(res.events.at(-1)?.event).toBe('done');
  });

  it.each([['no token', (): string | undefined => undefined, 401]])(
    'answers %s with %i before streaming',
    async (_label, token, status) => {
      const res = await ask(publishedLesson, 'Hi', token());

      expect(res.status).toBe(status);
      expect(res.events).toEqual([]);
    },
  );

  it("answers another org's lesson with 404 NOT_FOUND", async () => {
    const res = await ask(publishedLesson, 'Hi', b.learner.token);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: expect.any(String),
    });
  });

  it('hides a draft lesson from a learner with 404', async () => {
    const res = await ask(draftLesson, 'Hi', a.learner.token);

    expect(res.status).toBe(404);
  });

  it('answers an unknown lesson with 404', async () => {
    const res = await ask(
      new Types.ObjectId().toHexString(),
      'Hi',
      a.learner.token,
    );

    expect(res.status).toBe(404);
  });

  it.each([
    ['a malformed lesson id', 'not-an-id', 'Hi'],
    ['a blank question', 'LESSON', '   '],
    [
      'a question that is too long',
      'LESSON',
      'x'.repeat(MAX_QUESTION_LENGTH + 1),
    ],
  ])('rejects %s with 400', async (_label, lesson, q) => {
    const lessonId = lesson === 'LESSON' ? publishedLesson : lesson;

    const res = await ask(lessonId, q, a.learner.token);

    expect(res.status).toBe(400);
    expect(res.events).toEqual([]);
  });

  it('rejects a missing question with 400', async () => {
    const res = await getSse(
      app,
      `/lessons/${publishedLesson}/tutor`,
      a.learner.token,
    );

    expect(res.status).toBe(400);
  });

  it('accepts a question of exactly the maximum length', async () => {
    const res = await ask(
      publishedLesson,
      'x'.repeat(MAX_QUESTION_LENGTH),
      a.learner.token,
    );

    expect(res.status).toBe(200);
  });

  it('ends the stream with an error event when the provider fails', async () => {
    vi.spyOn(app.get(LlmProvider), 'stream').mockImplementation(() => {
      throw new LlmProviderError('mock', 503, 'down');
    });

    const res = await ask(publishedLesson, 'Hi', a.learner.token);

    expect(res.status).toBe(200);
    expect(res.events).toEqual([
      {
        id: '1',
        event: 'error',
        data: { code: 'LLM_UNAVAILABLE', message: expect.any(String) },
      },
    ]);
  });

  it('reports a provider rate limit as RATE_LIMITED', async () => {
    vi.spyOn(app.get(LlmProvider), 'stream').mockImplementation(() => {
      throw new LlmProviderError('mock', 429, 'slow down');
    });

    const res = await ask(publishedLesson, 'Hi', a.learner.token);

    expect(res.events).toEqual([
      expect.objectContaining({
        event: 'error',
        data: expect.objectContaining({ code: 'RATE_LIMITED' }),
      }),
    ]);
  });

  it('aborts the provider call when the client disconnects', async () => {
    let providerSignal: AbortSignal | undefined;
    vi.spyOn(app.get(LlmProvider), 'stream').mockImplementation(
      async function* (
        _messages,
        _tools,
        signal,
      ): AsyncIterable<LlmStreamEvent> {
        providerSignal = signal;
        yield { type: 'token', text: 'Thinking' };
        await new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(new Error('aborted'))),
        );
      },
    );
    const server = createServer(
      app.getHttpAdapter().getInstance() as RequestListener,
    ).listen(0);
    const { port } = server.address() as AddressInfo;

    await new Promise<void>((resolve, reject) => {
      const req = httpRequest(
        {
          port,
          path: `/lessons/${publishedLesson}/tutor?q=hi`,
          headers: { authorization: `Bearer ${a.learner.token}` },
        },
        res =>
          res.once('data', () => {
            req.destroy();
            resolve();
          }),
      );
      req.on('error', reject);
      req.end();
    });
    for (let tries = 0; tries < 50 && !providerSignal?.aborted; tries += 1) {
      await sleep(10);
    }
    server.close();

    expect(providerSignal?.aborted).toBe(true);
  });

  describe('tools', () => {
    interface ToolRun {
      result: { ok: boolean; error?: string };
      content: unknown;
      answer: string;
    }

    async function callTool(
      name: string,
      args: object,
      token = a.learner.token,
      lessonId = publishedLesson,
    ): Promise<ToolRun> {
      const stream = vi.spyOn(app.get(LlmProvider), 'stream');

      const res = await ask(
        lessonId,
        `/tool ${name} ${JSON.stringify(args)}`,
        token,
      );

      expect(res.status).toBe(200);
      const result = res.events.find(event => event.event === 'tool_result');
      const toolMessage = stream.mock.lastCall?.[0].at(-1);
      expect(toolMessage?.role).toBe('tool');
      return {
        result: result?.data as ToolRun['result'],
        content: JSON.parse(toolMessage?.content ?? 'null') as unknown,
        answer: answerText(res),
      };
    }

    it('get_lesson_content reads another lesson of the same org', async () => {
      const run = await callTool('get_lesson_content', {
        lessonId: published.lessonIds[1],
      });

      expect(run.result.ok).toBe(true);
      expect(run.content).toEqual({
        ...SCOPE_CHAINS,
        estimatedMinutes: 5,
        truncated: false,
      });
    });

    it("get_lesson_content cannot read another org's lesson", async () => {
      const run = await callTool('get_lesson_content', {
        lessonId: otherOrg.lessonIds[0],
      });

      expect(run.result).toEqual(
        expect.objectContaining({ ok: false, error: 'NOT_FOUND' }),
      );
      expect(JSON.stringify(run.content)).not.toContain('hoisting');
      expect(run.answer).not.toContain('hoisting');
    });

    it('ignores an orgId argument from the model', async () => {
      const run = await callTool('get_lesson_content', {
        lessonId: otherOrg.lessonIds[0],
        orgId: b.orgId,
      });

      expect(run.result.error).toBe('NOT_FOUND');
    });

    it('get_lesson_content hides a draft lesson from a learner', async () => {
      const run = await callTool('get_lesson_content', {
        lessonId: draftLesson,
      });

      expect(run.result.error).toBe('NOT_FOUND');
    });

    it("get_learner_progress reports the caller's enrollment", async () => {
      const { token } = a.otherLearner;
      await mutate(token, ENROLL, { courseId: published.courseId });
      await mutate(token, COMPLETE_LESSON, { lessonId: publishedLesson });

      const enrolled = await callTool('get_learner_progress', {}, token);
      const notEnrolled = await callTool('get_learner_progress', {});

      expect(enrolled.content).toEqual({
        enrolled: true,
        completedLessons: 1,
        totalLessons: 2,
        completedLessonIds: [publishedLesson],
      });
      expect(notEnrolled.content).toMatchObject({
        enrolled: false,
        completedLessons: 0,
      });
    });

    it("get_learner_progress cannot read another org's course", async () => {
      const run = await callTool('get_learner_progress', {
        courseId: otherOrg.courseId,
      });

      expect(run.result.error).toBe('NOT_FOUND');
    });

    it('search_course_lessons finds lessons of the current course', async () => {
      const run = await callTool('search_course_lessons', {
        query: 'SCOPE CHAIN',
      });

      expect(run.content).toEqual({
        results: [
          {
            lessonId: published.lessonIds[1],
            title: SCOPE_CHAINS.title,
            snippet: SCOPE_CHAINS.body,
          },
        ],
      });
    });

    it("search_course_lessons never returns another org's lessons", async () => {
      const run = await callTool('search_course_lessons', {
        query: 'hoisting',
      });

      expect(run.content).toEqual({ results: [] });
    });

    it('search_course_lessons treats the query as plain text', async () => {
      const run = await callTool('search_course_lessons', { query: '.*' });

      expect(run.content).toEqual({ results: [] });
    });

    it.each([
      ['a blank search', 'search_course_lessons', { query: '  ' }],
      ['a malformed id', 'get_lesson_content', { lessonId: 'nope' }],
    ])(
      'reports %s as BAD_USER_INPUT to the model',
      async (_label, name, args) => {
        const run = await callTool(name, args);

        expect(run.result).toEqual(
          expect.objectContaining({ ok: false, error: 'BAD_USER_INPUT' }),
        );
      },
    );

    it('reports an unknown tool to the model', async () => {
      const run = await callTool('drop_database', {});

      expect(run.result.error).toBe('UNKNOWN_TOOL');
    });
  });

  describe('sessions', () => {
    const lesson = (): string => published.lessonIds[1] ?? '';

    const sessionIdOf = (res: SseResponse): string =>
      (res.events.at(-1)?.data as { sessionId: string }).sessionId;

    const conversation = (messages: LlmMessage[]): string[] =>
      messages
        .filter(
          message => message.role === 'user' || message.role === 'assistant',
        )
        .map(message => `${message.role}: ${message.content}`);

    it('continues the same session and sends the earlier exchange as history', async () => {
      const { token } = a.otherInstructor;
      const first = await ask(lesson(), 'First question', token);

      const stream = vi.spyOn(app.get(LlmProvider), 'stream');
      const second = await ask(lesson(), 'Second question', token);

      expect(sessionIdOf(second)).toBe(sessionIdOf(first));
      expect(conversation(stream.mock.calls[0]?.[0] ?? [])).toEqual([
        'user: First question',
        `assistant: ${answerText(first)}`,
        'user: Second question',
      ]);
    });

    it('keeps a separate session per user', async () => {
      const mine = await ask(lesson(), 'Mine', a.admin.token);

      const stream = vi.spyOn(app.get(LlmProvider), 'stream');
      const theirs = await ask(lesson(), 'Theirs', a.otherLearner.token);

      expect(sessionIdOf(theirs)).not.toBe(sessionIdOf(mine));
      expect(conversation(stream.mock.calls[0]?.[0] ?? [])).toEqual([
        'user: Theirs',
      ]);
    });

    it(`sends at most ${HISTORY_MESSAGES} earlier messages`, async () => {
      const { token } = a.instructor;
      for (const q of ['Q1', 'Q2', 'Q3', 'Q4']) await ask(lesson(), q, token);

      const stream = vi.spyOn(app.get(LlmProvider), 'stream');
      await ask(lesson(), 'Q5', token);

      const sent = conversation(stream.mock.calls[0]?.[0] ?? []);
      expect(sent).toHaveLength(HISTORY_MESSAGES + 1);
      expect(sent[0]).toBe('user: Q2');
      expect(sent.at(-1)).toBe('user: Q5');
    });

    it('does not save an exchange that failed', async () => {
      const { token } = a.learner;
      const stream = vi.spyOn(app.get(LlmProvider), 'stream');
      stream.mockImplementationOnce(() => {
        throw new LlmProviderError('mock', 503, 'down');
      });
      const failed = await ask(lesson(), 'Lost question', token);
      expect(failed.events.at(-1)?.event).toBe('error');

      await ask(lesson(), 'Next question', token);

      expect(conversation(stream.mock.calls[1]?.[0] ?? [])).toEqual([
        'user: Next question',
      ]);
    });
  });

  describe('rate limit', () => {
    const LIMIT = 2;
    let limited: INestApplication<App>;

    beforeAll(async () => {
      limited = await createTestApp({ TUTOR_RATE_LIMIT_PER_MINUTE: LIMIT });
    });

    afterAll(async () => {
      await limited.close();
    });

    const askLimited = (token: string): Promise<SseResponse> =>
      getSse(limited, `/lessons/${publishedLesson}/tutor?q=Hi`, token);

    it(`answers question ${LIMIT + 1} within a minute with 429 RATE_LIMITED`, async () => {
      const { token } = a.learner;
      for (let n = 0; n < LIMIT; n += 1) {
        expect((await askLimited(token)).status).toBe(200);
      }

      const res = await askLimited(token);

      expect(res.status).toBe(429);
      expect(res.body).toEqual({
        statusCode: 429,
        code: 'RATE_LIMITED',
        message: expect.any(String),
      });
      expect(res.events).toEqual([]);
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('counts each user separately', async () => {
      const res = await askLimited(a.otherLearner.token);

      expect(res.status).toBe(200);
    });

    it('leaves GraphQL alone', async () => {
      const res = await gqlAs(
        limited,
        a.learner.token,
        '{ courses(first: 1) { edges { node { id } } } }',
      );

      expect(res.status).toBe(200);
      expect(res.body.errors).toBeUndefined();
    });
  });
});
