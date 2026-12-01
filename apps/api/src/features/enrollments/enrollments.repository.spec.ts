import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { Types, type Model } from 'mongoose';
import { inject } from 'vitest';
import { configureMongoose } from '~/platform/database/configure-mongoose.js';
import {
  afterCursor,
  newestFirst,
} from '~/platform/graphql/pagination/connection.js';
import {
  decodeCursor,
  type CursorPosition,
} from '~/platform/graphql/pagination/cursor.js';
import { TenantContext } from '~/platform/tenancy/tenant-context.js';
import { Enrollment, EnrollmentSchema } from './enrollment.schema.js';
import { EnrollmentsRepository } from './enrollments.repository.js';

configureMongoose();

describe('EnrollmentsRepository under concurrent retries', () => {
  const orgId = new Types.ObjectId();
  let moduleRef: TestingModule;
  let enrollments: EnrollmentsRepository;
  let model: Model<Enrollment>;

  const inOrg = <T>(fn: () => Promise<T>): Promise<T> =>
    TenantContext.run({ kind: 'tenant', orgId }, fn);

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(inject('mongoUri'), {
          dbName: 'enrollments_repository_spec',
        }),
        MongooseModule.forFeature([
          { name: Enrollment.name, schema: EnrollmentSchema },
        ]),
      ],
      providers: [EnrollmentsRepository],
    }).compile();
    enrollments = moduleRef.get(EnrollmentsRepository);
    model = moduleRef.get<Model<Enrollment>>(getModelToken(Enrollment.name));
    await model.db.dropDatabase();
    await model.syncIndexes();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('creates exactly one enrollment for ten simultaneous enroll calls', async () => {
    const courseId = new Types.ObjectId();
    const userId = new Types.ObjectId();

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        inOrg(() => enrollments.enroll(courseId, userId)),
      ),
    );

    const ids = new Set(results.map(result => result._id.toHexString()));
    expect(ids.size).toBe(1);
    const stored = await TenantContext.runAsSystem('test', () =>
      model.find({ courseId, userId }).lean().exec(),
    );
    expect(stored).toHaveLength(1);
    expect(stored[0]?.orgId.equals(orgId)).toBe(true);
  });

  it('records a lesson once for simultaneous completeLesson calls', async () => {
    const courseId = new Types.ObjectId();
    const userId = new Types.ObjectId();
    const lessonId = new Types.ObjectId();
    await inOrg(() => enrollments.enroll(courseId, userId));

    await Promise.all(
      Array.from({ length: 3 }, () =>
        inOrg(() => enrollments.completeLesson(courseId, userId, lessonId)),
      ),
    );

    const stored = await inOrg(() => enrollments.findOne(courseId, userId));
    expect(stored?.completedLessonIds.map(String)).toEqual([String(lessonId)]);
  });

  it('does not complete a lesson without an enrollment', async () => {
    const result = await inOrg(() =>
      enrollments.completeLesson(
        new Types.ObjectId(),
        new Types.ObjectId(),
        new Types.ObjectId(),
      ),
    );

    expect(result).toBeNull();
  });
});

describe('EnrollmentsRepository.findPageForUser', () => {
  const orgId = new Types.ObjectId();
  const learnerId = new Types.ObjectId();
  let moduleRef: TestingModule;
  let enrollments: EnrollmentsRepository;
  let model: Model<Enrollment>;

  const inOrg = <T>(fn: () => Promise<T>): Promise<T> =>
    TenantContext.run({ kind: 'tenant', orgId }, fn);

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(inject('mongoUri'), {
          dbName: 'enrollments_pagination_spec',
        }),
        MongooseModule.forFeature([
          { name: Enrollment.name, schema: EnrollmentSchema },
        ]),
      ],
      providers: [EnrollmentsRepository],
    }).compile();
    enrollments = moduleRef.get(EnrollmentsRepository);
    model = moduleRef.get<Model<Enrollment>>(getModelToken(Enrollment.name));
    await model.db.dropDatabase();
    await model.syncIndexes();
    await seedEnrollments(learnerId, 120);
    await seedEnrollments(new Types.ObjectId(), 80);
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  async function seedEnrollments(
    userId: Types.ObjectId,
    count: number,
  ): Promise<void> {
    const start = Date.UTC(2026, 0, 1);
    await inOrg(() =>
      model.insertMany(
        Array.from({ length: count }, (_, i) => {
          const at = new Date(start + ((i * 7) % 40) * 1000);
          return {
            courseId: new Types.ObjectId(),
            userId,
            enrolledAt: at,
            lastActivityAt: at,
          };
        }),
      ),
    );
  }

  it("visits each of the learner's enrollments once, newest first", async () => {
    const seen: string[] = [];
    let after: CursorPosition | undefined;
    do {
      const page = await inOrg(() =>
        enrollments.findPageForUser(learnerId, { first: 25, after }),
      );
      seen.push(...page.edges.map(edge => edge.node._id.toHexString()));
      const { hasNextPage, endCursor } = page.pageInfo;
      after = hasNextPage && endCursor ? decodeCursor(endCursor) : undefined;
    } while (after);

    const expected = await inOrg(() =>
      model
        .find({ userId: learnerId })
        .sort(newestFirst('enrolledAt'))
        .lean()
        .exec(),
    );
    expect(seen).toHaveLength(120);
    expect(seen).toEqual(expected.map(row => row._id.toHexString()));
  });

  it.each([
    ['the first page', false],
    ['a later page', true],
  ])('reads %s from the index without sorting', async (_label, paged) => {
    const cursorRow = await inOrg(() =>
      model
        .findOne({ userId: learnerId })
        .sort(newestFirst('enrolledAt'))
        .skip(40)
        .lean()
        .exec(),
    );
    if (!cursorRow) throw new Error('seed data missing');
    const after = paged
      ? { sortValue: cursorRow.enrolledAt, id: cursorRow._id }
      : undefined;

    const explain = await inOrg(() =>
      model
        .find({ userId: learnerId, ...afterCursor('enrolledAt', after) })
        .sort(newestFirst('enrolledAt'))
        .limit(21)
        .explain('queryPlanner')
        .exec(),
    );

    const { queryPlanner } = explain as unknown as {
      queryPlanner: { winningPlan: unknown };
    };
    const plan = JSON.stringify(queryPlanner.winningPlan);
    expect(plan).toContain(
      '"indexName":"orgId_1_userId_1_enrolledAt_-1__id_-1"',
    );
    expect(plan).not.toMatch(/"stage":"SORT/);
  });
});
