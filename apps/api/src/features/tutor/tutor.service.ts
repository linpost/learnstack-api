import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import type { Actor } from '~/features/auth/actor.js';
import { CoursesService } from '~/features/courses/courses.service.js';
import { LessonsService } from '~/features/lessons/lessons.service.js';
import { LlmProvider } from '~/platform/llm/llm-provider.js';
import type { LlmMessage } from '~/platform/llm/llm.types.js';
import { tutorPromptV1 } from '~/platform/llm/prompts/tutor.v1.js';
import type { TutorEvent } from './tutor-event.js';
import type { TutorToolContext } from './tools/tutor-tool.js';
import { runToolLoop } from './tool-loop.js';
import { TutorTools } from './tools/tutor-tools.js';
import { TutorSessionsRepository } from './sessions/tutor-sessions.repository.js';

export const HISTORY_MESSAGES = 6;

export interface TutorConversation {
  context: TutorToolContext;
  question: string;
  messages: LlmMessage[];
}

@Injectable()
export class TutorService {
  constructor(
    private readonly lessons: LessonsService,
    private readonly courses: CoursesService,
    private readonly tools: TutorTools,
    private readonly sessions: TutorSessionsRepository,
    private readonly llm: LlmProvider,
  ) {}

  async start(
    lessonId: Types.ObjectId,
    question: string,
    actor: Actor,
  ): Promise<TutorConversation> {
    const lesson = await this.lessons.findVisible(lessonId, actor);
    const course = await this.courses.findVisible(lesson.courseId, actor);
    const history = await this.sessions.recentMessages(
      { userId: actor.userId, lessonId: lesson._id },
      HISTORY_MESSAGES,
    );
    const system = tutorPromptV1.system({
      courseId: course._id.toHexString(),
      courseTitle: course.title,
      lessonId: lesson._id.toHexString(),
      lessonTitle: lesson.title,
    });
    return {
      context: { actor, lessonId: lesson._id, courseId: course._id },
      question,
      messages: [
        { role: 'system', content: system },
        ...history.map(({ role, content }) => ({ role, content })),
        { role: 'user', content: question },
      ],
    };
  }

  async *answer(
    conversation: TutorConversation,
    signal: AbortSignal,
  ): AsyncIterable<TutorEvent> {
    const { context, question } = conversation;
    const result = yield* runToolLoop(
      this.llm,
      this.tools.for(context),
      conversation.messages,
      signal,
    );
    const sessionId = await this.sessions.recordExchange(
      { userId: context.actor.userId, lessonId: context.lessonId },
      {
        question,
        ...result,
        promptVersion: tutorPromptV1.version,
        provider: this.llm.name,
        model: this.llm.model,
      },
    );
    yield {
      type: 'done',
      sessionId: sessionId.toHexString(),
      usage: result.usage,
    };
  }
}
