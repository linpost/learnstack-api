import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { Types, type Model } from 'mongoose';
import { inject } from 'vitest';
import { configureMongoose } from '~/platform/database/configure-mongoose.js';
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
