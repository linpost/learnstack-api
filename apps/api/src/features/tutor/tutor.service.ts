import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import type { Actor } from '~/features/auth/actor.js';
import { CoursesService } from '~/features/courses/courses.service.js';
import { LessonsService } from '~/features/lessons/lessons.service.js';
import { LlmProvider } from '~/platform/llm/llm-provider.js';
import type { LlmMessage, TokenUsage } from '~/platform/llm/llm.types.js';
import { tutorPromptV1 } from '~/platform/llm/prompts/tutor.v1.js';
import type { TutorEvent } from './tutor-event.js';

export interface TutorConversation {
  actor: Actor;
  messages: LlmMessage[];
}

@Injectable()
export class TutorService {
  constructor(
    private readonly lessons: LessonsService,
    private readonly courses: CoursesService,
    private readonly llm: LlmProvider,
  ) {}

  async start(
    lessonId: Types.ObjectId,
    question: string,
    actor: Actor,
  ): Promise<TutorConversation> {
    const lesson = await this.lessons.findVisible(lessonId, actor);
    const course = await this.courses.findVisible(lesson.courseId, actor);
    const system = tutorPromptV1.system({
      courseId: course._id.toHexString(),
      courseTitle: course.title,
      lessonId: lesson._id.toHexString(),
      lessonTitle: lesson.title,
    });
    return {
      actor,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: question },
      ],
    };
  }

  async *answer(
    conversation: TutorConversation,
    signal: AbortSignal,
  ): AsyncIterable<TutorEvent> {
    const usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
    for await (const event of this.llm.stream(
      conversation.messages,
      [],
      signal,
    )) {
      if (event.type === 'token') yield event;
      if (event.type === 'done') addUsage(usage, event.usage);
    }
    yield { type: 'done', usage };
  }
}

function addUsage(total: TokenUsage, more: TokenUsage): void {
  total.inputTokens += more.inputTokens;
  total.outputTokens += more.outputTokens;
}
