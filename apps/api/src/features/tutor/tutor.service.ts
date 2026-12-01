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

export interface TutorConversation {
  context: TutorToolContext;
  messages: LlmMessage[];
}

@Injectable()
export class TutorService {
  constructor(
    private readonly lessons: LessonsService,
    private readonly courses: CoursesService,
    private readonly tools: TutorTools,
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
      context: { actor, lessonId: lesson._id, courseId: course._id },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: question },
      ],
    };
  }

  answer(
    conversation: TutorConversation,
    signal: AbortSignal,
  ): AsyncIterable<TutorEvent> {
    return runToolLoop(
      this.llm,
      this.tools.for(conversation.context),
      conversation.messages,
      signal,
    );
  }
}
