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
import { LlmProvider } from '~/platform/llm/llm-provider.js';
import { LlmProviderError } from '~/platform/llm/llm-provider.error.js';
import type { LlmStreamEvent } from '~/platform/llm/llm.types.js';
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

describe('tutor stream', () => {
  let app: INestApplication<App>;
  let a: TestTenant;
  let b: TestTenant;
  let publishedLesson: string;
  let draftLesson: string;

  beforeAll(async () => {
    app = await createTestApp();
    a = await createTenant(app);
    b = await createTenant(app);
    publishedLesson = await createLesson(a, { publish: true });
    draftLesson = await createLesson(a, { publish: false });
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

  async function createLesson(
    tenant: TestTenant,
    { publish }: { publish: boolean },
  ): Promise<string> {
    const { token } = tenant.instructor;
    const { createCourse } = await mutate<{ createCourse: { id: string } }>(
      token,
      CREATE_COURSE,
      { input: { title: 'Closures 101', description: '' } },
    );
    const { createLesson } = await mutate<{ createLesson: { id: string } }>(
      token,
      CREATE_LESSON,
      {
        input: {
          courseId: createCourse.id,
          title: 'Closures',
          body: 'A closure keeps access to its outer scope.',
          estimatedMinutes: 5,
        },
      },
    );
    if (publish) {
      await mutate(token, PUBLISH_COURSE, { id: createCourse.id });
    }
    return createLesson.id;
  }

  const ask = (
    lessonId: string,
    q: string,
    token?: string,
  ): Promise<SseResponse> =>
    getSse(app, `/lessons/${lessonId}/tutor?q=${encodeURIComponent(q)}`, token);

  it('streams tokens, then done with usage, as numbered SSE events', async () => {
    const res = await ask(
      publishedLesson,
      'What is a closure?',
      a.learner.token,
    );

    expect(res.status).toBe(200);
    expect(res.contentType).toMatch(/^text\/event-stream/);
    const types = res.events.map(event => event.event);
    expect(types.at(-1)).toBe('done');
    expect(types.slice(0, -1).every(type => type === 'token')).toBe(true);
    expect(res.events.map(event => event.id)).toEqual(
      res.events.map((_, index) => String(index + 1)),
    );
    const text = res.events
      .filter(event => event.event === 'token')
      .map(event => (event.data as { text: string }).text)
      .join('');
    expect(text).toMatch(/^This is the mock tutor\./);
    expect(res.events.at(-1)?.data).toEqual({
      usage: {
        inputTokens: expect.any(Number),
        outputTokens: expect.any(Number),
      },
    });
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
});
