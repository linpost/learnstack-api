import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { LessonsModule } from '~/features/lessons/lessons.module.js';
import { LlmModule } from '~/platform/llm/llm.module.js';
import { LessonQuizResolver } from './lesson-quiz.resolver.js';
import { QuizLoaders } from './quiz.loaders.js';
import { Quiz, QuizSchema } from './quiz.schema.js';
import { QuizzesRepository } from './quizzes.repository.js';
import { QuizzesResolver } from './quizzes.resolver.js';
import { QuizzesService } from './quizzes.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Quiz.name, schema: QuizSchema }]),
    LessonsModule,
    LlmModule,
  ],
  providers: [
    QuizzesRepository,
    QuizzesService,
    QuizzesResolver,
    LessonQuizResolver,
    QuizLoaders,
  ],
})
export class QuizzesModule {}
