import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { Quiz, type GeneratedQuiz } from './quiz.schema.js';

@Injectable()
export class QuizzesRepository {
  constructor(
    @InjectModel(Quiz.name)
    private readonly quizzes: Model<Quiz>,
  ) {}

  findForLesson(lessonId: Types.ObjectId): Promise<Quiz | null> {
    return this.quizzes.findOne({ lessonId }).lean().exec();
  }

  findForLessons(lessonIds: readonly Types.ObjectId[]): Promise<Quiz[]> {
    return this.quizzes
      .find({ lessonId: { $in: lessonIds } })
      .lean()
      .exec();
  }

  save(lessonId: Types.ObjectId, quiz: GeneratedQuiz): Promise<Quiz> {
    return this.quizzes
      .findOneAndUpdate(
        { lessonId },
        { $set: quiz },
        { upsert: true, returnDocument: 'after' },
      )
      .orFail()
      .lean()
      .exec();
  }
}
