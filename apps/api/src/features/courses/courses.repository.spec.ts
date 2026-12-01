import { MongooseModule } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { inject } from 'vitest';
import { configureMongoose } from '~/platform/database/configure-mongoose.js';
import { TenantContext } from '~/platform/tenancy/tenant-context.js';
import type { Course } from './course.schema.js';
import { CoursesModule } from './courses.module.js';
import { CoursesRepository } from './courses.repository.js';

configureMongoose();

describe('CoursesRepository lesson order', () => {
  const orgId = new Types.ObjectId();
  let moduleRef: TestingModule;
  let courses: CoursesRepository;

  const inOrg = <T>(fn: () => Promise<T>): Promise<T> =>
    TenantContext.run({ kind: 'tenant', orgId }, fn);

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(inject('mongoUri'), {
          dbName: 'courses_repository_spec',
        }),
        CoursesModule,
      ],
    }).compile();
    courses = moduleRef.get(CoursesRepository);
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  function newCourse(): Promise<Course> {
    return inOrg(() =>
      courses.create({
        title: 'Course',
        description: '',
        authorId: new Types.ObjectId(),
      }),
    );
  }

  async function appendLessons(
    courseId: Types.ObjectId,
    count: number,
    maxLessons: number,
  ): Promise<Array<Course | null>> {
    const results: Array<Course | null> = [];
    for (let i = 0; i < count; i += 1) {
      results.push(
        await inOrg(() =>
          courses.appendLesson(courseId, new Types.ObjectId(), maxLessons),
        ),
      );
    }
    return results;
  }

  it('stops appending lessons at the limit', async () => {
    const course = await newCourse();

    const results = await appendLessons(course._id, 3, 2);

    expect(results.map(result => result !== null)).toEqual([true, true, false]);
    const stored = await inOrg(() => courses.findById(course._id));
    expect(stored?.lessonOrder).toHaveLength(2);
  });

  it('reorders only with exactly the same set of lessons', async () => {
    const course = await newCourse();
    await appendLessons(course._id, 3, 10);
    const stored = await inOrg(() => courses.findById(course._id));
    const order = stored?.lessonOrder ?? [];
    const reversed = [...order].reverse();

    const reordered = await inOrg(() =>
      courses.reorderLessons(course._id, reversed),
    );
    expect(reordered?.lessonOrder.map(String)).toEqual(reversed.map(String));

    const missingOne = await inOrg(() =>
      courses.reorderLessons(course._id, reversed.slice(1)),
    );
    const withStranger = await inOrg(() =>
      courses.reorderLessons(course._id, [
        ...reversed.slice(1),
        new Types.ObjectId(),
      ]),
    );
    expect(missingOne).toBeNull();
    expect(withStranger).toBeNull();
  });
});
