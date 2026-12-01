import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Enrollment } from './enrollment.schema.js';
import { CourseStats } from './course-stats.model.js';

@Injectable()
export class EnrollmentsRepository {
  constructor(
    @InjectModel(Enrollment.name)
    private readonly enrollments: Model<Enrollment>,
  ) {}

  enroll(
    courseId: Types.ObjectId,
    userId: Types.ObjectId,
  ): Promise<Enrollment> {
    const now = new Date();
    return this.enrollments
      .findOneAndUpdate(
        { courseId, userId },
        { $setOnInsert: { enrolledAt: now, lastActivityAt: now } },
        { upsert: true, returnDocument: 'after' },
      )
      .orFail()
      .lean()
      .exec();
  }

  findOne(
    courseId: Types.ObjectId,
    userId: Types.ObjectId,
  ): Promise<Enrollment | null> {
    return this.enrollments.findOne({ courseId, userId }).lean().exec();
  }

  completeLesson(
    courseId: Types.ObjectId,
    userId: Types.ObjectId,
    lessonId: Types.ObjectId,
  ): Promise<Enrollment | null> {
    return this.enrollments
      .findOneAndUpdate(
        { courseId, userId },
        {
          $addToSet: { completedLessonIds: lessonId },
          $set: { lastActivityAt: new Date() },
        },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
  }

  async statsForCourse(
    courseId: Types.ObjectId,
    lessonOrder: Types.ObjectId[],
  ): Promise<CourseStats> {
    const completedShare =
      lessonOrder.length === 0
        ? 0
        : {
            $divide: [
              {
                $size: {
                  $setIntersection: ['$completedLessonIds', lessonOrder],
                },
              },
              lessonOrder.length,
            ],
          };
    const [stats] = await this.enrollments
      .aggregate<CourseStats>([
        { $match: { courseId } },
        {
          $group: {
            _id: null,
            enrolledCount: { $sum: 1 },
            completionRate: { $avg: completedShare },
          },
        },
        { $project: { _id: 0, enrolledCount: 1, completionRate: 1 } },
      ])
      .exec();
    return stats ?? { enrolledCount: 0, completionRate: 0 };
  }
}
