import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Course, CourseChanges, NewCourse } from './course.schema.js';
import { Model, Types } from 'mongoose';
import { CourseStatus } from './course-status.js';
import {
  afterCursor,
  ConnectionOf,
  newestFirst,
  PageRequest,
  toConnection,
} from '~/platform/graphql/pagination/connection.js';

@Injectable()
export class CoursesRepository {
  constructor(
    @InjectModel(Course.name) private readonly courses: Model<Course>,
  ) {}

  async create(input: NewCourse): Promise<Course> {
    const created = await this.courses.create(input);
    return created.toObject();
  }

  findById(id: Types.ObjectId): Promise<Course | null> {
    return this.courses.findById(id).lean().exec();
  }

  findByIds(ids: readonly Types.ObjectId[]): Promise<Course[]> {
    return this.courses
      .find({ _id: { $in: ids } })
      .lean()
      .exec();
  }

  async findPage(
    status: CourseStatus | undefined,
    page: PageRequest,
  ): Promise<ConnectionOf<Course>> {
    const rows = await this.courses
      .find({
        ...(status ? { status } : {}),
        ...afterCursor('createdAt', page.after),
      })
      .sort(newestFirst('createdAt'))
      .limit(page.first + 1)
      .lean()
      .exec();
    return toConnection(rows, page, row => row.createdAt);
  }

  update(id: Types.ObjectId, changes: CourseChanges): Promise<Course | null> {
    return this.courses
      .findOneAndUpdate(
        { _id: id },
        { $set: changes },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
  }

  appendLesson(
    courseId: Types.ObjectId,
    lessonId: Types.ObjectId,
    maxLessons: number,
  ): Promise<Course | null> {
    return this.courses
      .findOneAndUpdate(
        {
          _id: courseId,
          [`lessonOrder.${maxLessons - 1}`]: { $exists: false },
        },
        { $push: { lessonOrder: lessonId } },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
  }

  reorderLessons(
    courseId: Types.ObjectId,
    lessonIds: Types.ObjectId[],
  ): Promise<Course | null> {
    return this.courses
      .findOneAndUpdate(
        {
          _id: courseId,
          lessonOrder: { $size: lessonIds.length, $all: lessonIds },
        },
        { $set: { lessonOrder: lessonIds } },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
  }

  publish(courseId: Types.ObjectId): Promise<Course | null> {
    return this.courses
      .findOneAndUpdate(
        { _id: courseId },
        { $set: { status: CourseStatus.PUBLISHED } },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
  }
}
