import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { Types, type Model } from 'mongoose';
import { inject } from 'vitest';
import { configureMongoose } from '~/platform/database/configure-mongoose.js';
import { TenantContext } from '~/platform/tenancy/tenant-context.js';
import { TutorSession, TutorSessionSchema } from './tutor-session.schema.js';
import {
  MAX_SESSION_MESSAGES,
  TutorSessionsRepository,
  type Exchange,
  type SessionKey,
} from './tutor-sessions.repository.js';

configureMongoose();

function exchange(
  question: string,
  overrides: Partial<Exchange> = {},
): Exchange {
  return {
    question,
    answer: `Answer to ${question}`,
    toolCalls: [{ name: 'get_lesson_content', arguments: {}, ok: true }],
    usage: { inputTokens: 10, outputTokens: 5 },
    promptVersion: 'tutor.v1',
    provider: 'mock',
    model: 'mock-1',
    ...overrides,
  };
}

describe('TutorSessionsRepository', () => {
  const orgA = new Types.ObjectId();
  const orgB = new Types.ObjectId();
  let moduleRef: TestingModule;
  let sessions: TutorSessionsRepository;
  let model: Model<TutorSession>;

  const inOrg = <T>(orgId: Types.ObjectId, fn: () => Promise<T>): Promise<T> =>
    TenantContext.run({ kind: 'tenant', orgId }, fn);

  const newKey = (): SessionKey => ({
    userId: new Types.ObjectId(),
    lessonId: new Types.ObjectId(),
  });

  const stored = (key: SessionKey): Promise<TutorSession[]> =>
    TenantContext.runAsSystem('test', () => model.find(key).lean().exec());

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(inject('mongoUri'), {
          dbName: 'tutor_sessions_repository_spec',
        }),
        MongooseModule.forFeature([
          { name: TutorSession.name, schema: TutorSessionSchema },
        ]),
      ],
      providers: [TutorSessionsRepository],
    }).compile();
    sessions = moduleRef.get(TutorSessionsRepository);
    model = moduleRef.get<Model<TutorSession>>(
      getModelToken(TutorSession.name),
    );
    await model.db.dropDatabase();
    await model.syncIndexes();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('creates the session on the first exchange', async () => {
    const key = newKey();

    const id = await inOrg(orgA, () =>
      sessions.recordExchange(key, exchange('What is a closure?')),
    );

    const [session] = await stored(key);
    expect(session?._id.equals(id)).toBe(true);
    expect(session?.orgId.equals(orgA)).toBe(true);
    expect(session).toMatchObject({
      promptVersion: 'tutor.v1',
      provider: 'mock',
      model: 'mock-1',
      tokenUsage: { inputTokens: 10, outputTokens: 5 },
      messages: [
        { role: 'user', content: 'What is a closure?' },
        {
          role: 'assistant',
          content: 'Answer to What is a closure?',
          toolCalls: [{ name: 'get_lesson_content', arguments: {}, ok: true }],
        },
      ],
    });
  });

  it('appends later exchanges to the same session and totals their usage', async () => {
    const key = newKey();

    const first = await inOrg(orgA, () =>
      sessions.recordExchange(key, exchange('One')),
    );
    const second = await inOrg(orgA, () =>
      sessions.recordExchange(key, exchange('Two', { model: 'mock-2' })),
    );

    expect(second.equals(first)).toBe(true);
    const [session] = await stored(key);
    expect(session?.messages).toHaveLength(4);
    expect(session?.tokenUsage).toEqual({ inputTokens: 20, outputTokens: 10 });
    expect(session?.model).toBe('mock-2');
  });

  it(`keeps only the last ${MAX_SESSION_MESSAGES} messages`, async () => {
    const key = newKey();
    const exchanges = MAX_SESSION_MESSAGES / 2 + 5;

    for (let n = 1; n <= exchanges; n += 1) {
      await inOrg(orgA, () => sessions.recordExchange(key, exchange(`Q${n}`)));
    }

    const [session] = await stored(key);
    expect(session?.messages).toHaveLength(MAX_SESSION_MESSAGES);
    expect(session?.messages[0]?.content).toBe('Q6');
    expect(session?.messages.at(-1)?.content).toBe(`Answer to Q${exchanges}`);
    expect(session?.tokenUsage.inputTokens).toBe(10 * exchanges);
  });

  it('returns the most recent messages, oldest first', async () => {
    const key = newKey();
    for (const question of ['One', 'Two', 'Three']) {
      await inOrg(orgA, () => sessions.recordExchange(key, exchange(question)));
    }

    const recent = await inOrg(orgA, () => sessions.recentMessages(key, 3));

    expect(recent.map(message => message.content)).toEqual([
      'Answer to Two',
      'Three',
      'Answer to Three',
    ]);
  });

  it('returns no history before the first exchange', async () => {
    expect(
      await inOrg(orgA, () => sessions.recentMessages(newKey(), 6)),
    ).toEqual([]);
  });

  it('creates exactly one session for simultaneous first questions', async () => {
    const key = newKey();

    const ids = await Promise.all(
      Array.from({ length: 10 }, (_, n) =>
        inOrg(orgA, () => sessions.recordExchange(key, exchange(`Q${n}`))),
      ),
    );

    expect(new Set(ids.map(id => id.toHexString())).size).toBe(1);
    const [session, ...others] = await stored(key);
    expect(others).toEqual([]);
    expect(session?.messages).toHaveLength(20);
  });

  it("neither reads nor appends to another org's session", async () => {
    const key = newKey();
    const inA = await inOrg(orgA, () =>
      sessions.recordExchange(key, exchange('Private')),
    );

    const seenFromB = await inOrg(orgB, () => sessions.recentMessages(key, 6));
    const inB = await inOrg(orgB, () =>
      sessions.recordExchange(key, exchange('Other org')),
    );

    expect(seenFromB).toEqual([]);
    expect(inB.equals(inA)).toBe(false);
    const sessionsForKey = await stored(key);
    const sessionA = sessionsForKey.find(session => session.orgId.equals(orgA));
    expect(sessionA?.messages.map(message => message.content)).toEqual([
      'Private',
      'Answer to Private',
    ]);
  });
});
