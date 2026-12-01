import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Lesson, LessonChanges, NewLesson } from './lesson.schema.js';

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class LessonsRepository {
  constructor(
    @InjectModel(Lesson.name)
    private readonly lessons: Model<Lesson>,
  ) {}

  async create(input: NewLesson): Promise<Lesson> {
    const created = await this.lessons.create(input);
    return created.toObject();
  }

  findById(id: Types.ObjectId): Promise<Lesson | null> {
    return this.lessons.findById(id).lean().exec();
  }

  findByIds(ids: readonly Types.ObjectId[]): Promise<Lesson[]> {
    return this.lessons
      .find({ _id: { $in: ids } })
      .lean()
      .exec();
  }

  findMatchingInCourse(
    courseId: Types.ObjectId,
    text: string,
  ): Promise<Lesson[]> {
    const pattern = new RegExp(escapeRegExp(text), 'i');
    return this.lessons
      .find({ courseId, $or: [{ title: pattern }, { body: pattern }] })
      .lean()
      .exec();
  }

  update(id: Types.ObjectId, changes: LessonChanges): Promise<Lesson | null> {
    return this.lessons
      .findOneAndUpdate(
        { _id: id },
        { $set: changes, $inc: { version: 1 } },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
  }
}
