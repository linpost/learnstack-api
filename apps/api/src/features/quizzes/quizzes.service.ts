import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import type { Actor } from '~/features/auth/actor.js';
import type { Lesson } from '~/features/lessons/lesson.schema.js';
import { LessonsService } from '~/features/lessons/lessons.service.js';
import { generateValidated } from '~/platform/llm/generate-validated.js';
import { LlmProvider } from '~/platform/llm/llm-provider.js';
import { quizPromptV1 } from '~/platform/llm/prompts/quiz.v1.js';
import { QuizOutput } from './quiz-output.js';
import type { Quiz } from './quiz.schema.js';
import { QuizzesRepository } from './quizzes.repository.js';

export const QUIZ_GENERATION_TIMEOUT_MS = 60_000;

@Injectable()
export class QuizzesService {
  constructor(
    private readonly lessons: LessonsService,
    private readonly quizzes: QuizzesRepository,
    private readonly llm: LlmProvider,
  ) {}

  async generate(lessonId: Types.ObjectId, actor: Actor): Promise<Quiz> {
    const lesson = await this.lessons.findEditable(lessonId, actor);
    const cached = await this.quizzes.findForLesson(lesson._id);
    if (cached && isCurrent(cached, lesson)) return cached;
    const { data, usage } = await generateValidated(
      this.llm,
      {
        messages: quizPromptV1.messages({
          lessonTitle: lesson.title,
          lessonBody: lesson.body,
        }),
        schema: QuizOutput,
        schemaName: 'quiz',
      },
      AbortSignal.timeout(QUIZ_GENERATION_TIMEOUT_MS),
    );
    return this.quizzes.save(lesson._id, {
      questions: data.questions,
      lessonVersion: lesson.version,
      promptVersion: quizPromptV1.version,
      provider: this.llm.name,
      model: this.llm.model,
      generatedBy: actor.userId,
      generatedAt: new Date(),
      usage,
    });
  }
}

function isCurrent(quiz: Quiz, lesson: Lesson): boolean {
  return (
    quiz.lessonVersion === lesson.version &&
    quiz.promptVersion === quizPromptV1.version
  );
}
