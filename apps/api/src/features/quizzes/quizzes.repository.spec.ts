import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { Types, type Model } from 'mongoose';
import { inject } from 'vitest';
import { configureMongoose } from '~/platform/database/configure-mongoose.js';
import { TenantContext } from '~/platform/tenancy/tenant-context.js';
import { Quiz, QuizSchema, type GeneratedQuiz } from './quiz.schema.js';
import { QuizzesRepository } from './quizzes.repository.js';

configureMongoose();

function generated(overrides: Partial<GeneratedQuiz> = {}): GeneratedQuiz {
  return {
    questions: [
      {
        prompt: 'What does a closure remember?',
        options: ['Its scope', 'Its caller', 'Its name', 'Nothing'],
        answerIndex: 0,
        explanation: 'A closure keeps the scope it was created in.',
      },
    ],
    lessonVersion: 1,
    promptVersion: 'quiz.v1',
    provider: 'mock',
    model: 'mock-1',
    generatedBy: new Types.ObjectId(),
    generatedAt: new Date(),
    usage: { inputTokens: 10, outputTokens: 5 },
    ...overrides,
  };
}

describe('QuizzesRepository', () => {
  const orgA = new Types.ObjectId();
  const orgB = new Types.ObjectId();
  let moduleRef: TestingModule;
  let quizzes: QuizzesRepository;
  let model: Model<Quiz>;

  const inOrg = <T>(orgId: Types.ObjectId, fn: () => Promise<T>): Promise<T> =>
    TenantContext.run({ kind: 'tenant', orgId }, fn);

  const stored = (lessonId: Types.ObjectId): Promise<Quiz[]> =>
    TenantContext.runAsSystem('test', () =>
      model.find({ lessonId }).lean().exec(),
    );

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(inject('mongoUri'), {
          dbName: 'quizzes_repository_spec',
        }),
        MongooseModule.forFeature([{ name: Quiz.name, schema: QuizSchema }]),
      ],
      providers: [QuizzesRepository],
    }).compile();
    quizzes = moduleRef.get(QuizzesRepository);
    model = moduleRef.get<Model<Quiz>>(getModelToken(Quiz.name));
    await model.db.dropDatabase();
    await model.syncIndexes();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it("creates the lesson's quiz in the caller's org", async () => {
    const lessonId = new Types.ObjectId();

    const saved = await inOrg(orgA, () => quizzes.save(lessonId, generated()));

    const [quiz] = await stored(lessonId);
    expect(quiz?._id.equals(saved._id)).toBe(true);
    expect(quiz?.orgId.equals(orgA)).toBe(true);
    expect(quiz).toMatchObject({ lessonVersion: 1, promptVersion: 'quiz.v1' });
  });

  it('replaces the quiz as a whole and keeps its id', async () => {
    const lessonId = new Types.ObjectId();
    const first = await inOrg(orgA, () => quizzes.save(lessonId, generated()));

    const second = await inOrg(orgA, () =>
      quizzes.save(
        lessonId,
        generated({ lessonVersion: 2, questions: [], model: 'mock-2' }),
      ),
    );

    expect(second._id.equals(first._id)).toBe(true);
    const [quiz, ...others] = await stored(lessonId);
    expect(others).toEqual([]);
    expect(quiz).toMatchObject({
      lessonVersion: 2,
      questions: [],
      model: 'mock-2',
    });
    expect(quiz?.orgId.equals(orgA)).toBe(true);
  });

  it('creates exactly one quiz for simultaneous saves', async () => {
    const lessonId = new Types.ObjectId();

    await Promise.all(
      Array.from({ length: 10 }, () =>
        inOrg(orgA, () => quizzes.save(lessonId, generated())),
      ),
    );

    expect(await stored(lessonId)).toHaveLength(1);
  });

  it("neither reads nor replaces another org's quiz", async () => {
    const lessonId = new Types.ObjectId();
    await inOrg(orgA, () => quizzes.save(lessonId, generated()));

    const seenFromB = await inOrg(orgB, () => quizzes.findForLesson(lessonId));
    const batchFromB = await inOrg(orgB, () =>
      quizzes.findForLessons([lessonId]),
    );
    await inOrg(orgB, () =>
      quizzes.save(lessonId, generated({ model: 'other-org' })),
    );

    expect(seenFromB).toBeNull();
    expect(batchFromB).toEqual([]);
    const quizA = (await stored(lessonId)).find(quiz =>
      quiz.orgId.equals(orgA),
    );
    expect(quizA?.model).toBe('mock-1');
  });
});
