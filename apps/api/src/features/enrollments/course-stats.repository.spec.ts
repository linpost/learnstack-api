import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { Types, type Model } from 'mongoose';
import { inject } from 'vitest';
import { configureMongoose } from '~/platform/database/configure-mongoose.js';
import { TenantContext } from '~/platform/tenancy/tenant-context.js';
import { Enrollment, EnrollmentSchema } from './enrollment.schema.js';
import { EnrollmentsRepository } from './enrollments.repository.js';

configureMongoose();

describe('EnrollmentsRepository.statsForCourse', () => {
  const orgId = new Types.ObjectId();
  const otherOrgId = new Types.ObjectId();
  let moduleRef: TestingModule;
  let enrollments: EnrollmentsRepository;
  let model: Model<Enrollment>;

  const inOrg = <T>(fn: () => Promise<T>, org = orgId): Promise<T> =>
    TenantContext.run({ kind: 'tenant', orgId: org }, fn);

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(inject('mongoUri'), {
          dbName: 'course_stats_repository_spec',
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

  async function enrollWithProgress(
    courseId: Types.ObjectId,
    completed: Types.ObjectId[],
    org = orgId,
  ): Promise<void> {
    const userId = new Types.ObjectId();
    await inOrg(() => enrollments.enroll(courseId, userId), org);
    for (const lessonId of completed) {
      await inOrg(
        () => enrollments.completeLesson(courseId, userId, lessonId),
        org,
      );
    }
  }

  it('averages completion over enrollments, ignoring lessons no longer in the course', async () => {
    const courseId = new Types.ObjectId();
    const lessons = Array.from({ length: 4 }, () => new Types.ObjectId());
    const [first, second] = lessons as [Types.ObjectId, Types.ObjectId];
    const removedLesson = new Types.ObjectId();
    await enrollWithProgress(courseId, []);
    await enrollWithProgress(courseId, [first, second]);
    await enrollWithProgress(courseId, lessons);
    await enrollWithProgress(courseId, [first, removedLesson]);
    await enrollWithProgress(courseId, lessons, otherOrgId);
    await enrollWithProgress(new Types.ObjectId(), lessons);

    const stats = await inOrg(() =>
      enrollments.statsForCourse(courseId, lessons),
    );

    expect(stats).toEqual({
      enrolledCount: 4,
      completionRate: (0 + 0.5 + 1 + 0.25) / 4,
    });
  });

  it('returns zeros when nobody is enrolled', async () => {
    const stats = await inOrg(() =>
      enrollments.statsForCourse(new Types.ObjectId(), [new Types.ObjectId()]),
    );

    expect(stats).toEqual({ enrolledCount: 0, completionRate: 0 });
  });

  it('does not divide by zero for a course without lessons', async () => {
    const courseId = new Types.ObjectId();
    await enrollWithProgress(courseId, []);

    const stats = await inOrg(() => enrollments.statsForCourse(courseId, []));

    expect(stats).toEqual({ enrolledCount: 1, completionRate: 0 });
  });

  it('reads enrollments through the (orgId, courseId) index', async () => {
    const plan = await inOrg(() =>
      model
        .aggregate([
          { $match: { courseId: new Types.ObjectId() } },
          {
            $group: {
              _id: null,
              enrolledCount: { $sum: 1 },
              completed: { $avg: { $size: '$completedLessonIds' } },
            },
          },
        ])
        .explain('queryPlanner'),
    );

    const serialized = JSON.stringify(plan);
    expect(serialized).toContain('"indexName":"orgId_1_courseId_1"');
    expect(serialized).not.toContain('COLLSCAN');
  });
});
