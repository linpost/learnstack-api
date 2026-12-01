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
import { CourseStatus } from './course-status.js';
import { Course } from './course.schema.js';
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

describe('CoursesRepository.findPage', () => {
  const orgId = new Types.ObjectId();
  let moduleRef: TestingModule;
  let courses: CoursesRepository;
  let model: Model<Course>;

  const inOrg = <T>(fn: () => Promise<T>): Promise<T> =>
    TenantContext.run({ kind: 'tenant', orgId }, fn);

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(inject('mongoUri'), {
          dbName: 'courses_pagination_spec',
        }),
        CoursesModule,
      ],
    }).compile();
    courses = moduleRef.get(CoursesRepository);
    model = moduleRef.get<Model<Course>>(getModelToken(Course.name));
    await model.db.dropDatabase();
    await model.syncIndexes();
    await seedCourses(200);
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  async function seedCourses(count: number): Promise<void> {
    const start = Date.UTC(2026, 0, 1);
    await inOrg(() =>
      model.insertMany(
        Array.from({ length: count }, (_, i) => ({
          title: `Course ${i}`,
          authorId: new Types.ObjectId(),
          status: i % 2 === 0 ? CourseStatus.PUBLISHED : CourseStatus.DRAFT,
          createdAt: new Date(start + ((i * 7) % 50) * 1000),
        })),
      ),
    );
  }

  async function cursorAt(position: number): Promise<CursorPosition> {
    const row = await inOrg(() =>
      model
        .findOne()
        .sort(newestFirst('createdAt'))
        .skip(position)
        .lean()
        .exec(),
    );
    if (!row) throw new Error(`no course at position ${position}`);
    return { sortValue: row.createdAt, id: row._id };
  }

  async function winningPlan(filter: Record<string, unknown>): Promise<string> {
    const explain = await inOrg(() =>
      model
        .find(filter)
        .sort(newestFirst('createdAt'))
        .limit(21)
        .explain('queryPlanner')
        .exec(),
    );
    const { queryPlanner } = explain as unknown as {
      queryPlanner: { winningPlan: unknown };
    };
    return JSON.stringify(queryPlanner.winningPlan);
  }

  it('visits every course once, newest first, through same-second ties', async () => {
    const seen: string[] = [];
    let after: CursorPosition | undefined;
    let pages = 0;
    do {
      const page = await inOrg(() =>
        courses.findPage(undefined, { first: 30, after }),
      );
      seen.push(...page.edges.map(edge => edge.node._id.toHexString()));
      const { hasNextPage, endCursor } = page.pageInfo;
      after = hasNextPage && endCursor ? decodeCursor(endCursor) : undefined;
      pages += 1;
    } while (after);

    const expected = await inOrg(() =>
      model.find().sort(newestFirst('createdAt')).lean().exec(),
    );
    expect(pages).toBe(7);
    expect(seen).toEqual(expected.map(course => course._id.toHexString()));
  });

  it('filters by status while paging', async () => {
    const page = await inOrg(() =>
      courses.findPage(CourseStatus.DRAFT, { first: 50 }),
    );

    expect(page.edges).toHaveLength(50);
    expect(page.pageInfo.hasNextPage).toBe(true);
    expect(page.edges.map(edge => edge.node.status)).toEqual(
      Array(50).fill(CourseStatus.DRAFT),
    );
  });

  it.each([
    ['the first page', undefined, 'orgId_1_createdAt_-1__id_-1'],
    [
      'the first page by status',
      CourseStatus.PUBLISHED,
      'orgId_1_status_1_createdAt_-1__id_-1',
    ],
  ])(
    'reads %s from the index without sorting',
    async (_label, status, index) => {
      const plan = await winningPlan(status ? { status } : {});

      expect(plan).toContain(`"indexName":"${index}"`);
      expect(plan).not.toMatch(/"stage":"SORT/);
    },
  );

  it.each([
    ['a later page', undefined, 'orgId_1_createdAt_-1__id_-1'],
    [
      'a later page by status',
      CourseStatus.PUBLISHED,
      'orgId_1_status_1_createdAt_-1__id_-1',
    ],
  ])(
    'reads %s from the index without sorting',
    async (_label, status, index) => {
      const after = await cursorAt(50);

      const plan = await winningPlan({
        ...(status ? { status } : {}),
        ...afterCursor('createdAt', after),
      });

      expect(plan).toContain(`"indexName":"${index}"`);
      expect(plan).not.toMatch(/"stage":"SORT/);
    },
  );
});
