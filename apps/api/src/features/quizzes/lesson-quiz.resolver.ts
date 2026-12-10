import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Lesson } from '~/features/lessons/lesson.schema.js';
import { Loaders } from '~/platform/graphql/loaders/loaders.decorator.js';
import { RequestLoaders } from '~/platform/graphql/loaders/request-loaders.js';
import { QuizLoaders } from './quiz.loaders.js';
import { Quiz } from './quiz.schema.js';

@Resolver(() => Lesson)
export class LessonQuizResolver {
  constructor(private readonly quizLoaders: QuizLoaders) {}

  @ResolveField(() => Quiz, { nullable: true })
  quiz(
    @Parent() lesson: Lesson,
    @Loaders() loaders: RequestLoaders,
  ): Promise<Quiz | null> {
    return this.quizLoaders.byLesson(loaders).load(lesson._id);
  }
}
