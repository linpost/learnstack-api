import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Enrollment } from './enrollment.schema.js';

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
}
