import { Injectable } from '@nestjs/common';
import type DataLoader from 'dataloader';
import type { Types } from 'mongoose';
import {
  inKeyOrder,
  LoaderKey,
  type RequestLoaders,
} from '~/platform/graphql/loaders/request-loaders.js';
import type { Quiz } from './quiz.schema.js';
import { QuizzesRepository } from './quizzes.repository.js';

const QUIZ_BY_LESSON = new LoaderKey<Types.ObjectId, Quiz | null>(
  'quizByLesson',
);

@Injectable()
export class QuizLoaders {
  constructor(private readonly quizzes: QuizzesRepository) {}

  byLesson(
    loaders: RequestLoaders,
  ): DataLoader<Types.ObjectId, Quiz | null, string> {
    return loaders.get(QUIZ_BY_LESSON, async lessonIds =>
      inKeyOrder(
        lessonIds,
        await this.quizzes.findForLessons(lessonIds),
        quiz => quiz.lessonId,
      ),
    );
  }
}
