import { z } from 'zod';
import type { LessonsService } from '~/features/lessons/lessons.service.js';
import {
  defineTool,
  objectIdArgument,
  objectIdOr,
  type TutorTool,
} from './tutor-tool.js';

const MAX_BODY_CHARACTERS = 8000;

export function getLessonContentTool(lessons: LessonsService): TutorTool {
  return defineTool({
    name: 'get_lesson_content',
    description:
      'Read a lesson: its title, body and estimated minutes. Reads the current lesson unless lessonId is given.',
    parameters: z.object({
      lessonId: objectIdArgument
        .optional()
        .describe('Defaults to the current lesson'),
    }),
    async run({ lessonId }, context) {
      const lesson = await lessons.findVisible(
        objectIdOr(lessonId, context.lessonId),
        context.actor,
      );
      return {
        title: lesson.title,
        body: lesson.body.slice(0, MAX_BODY_CHARACTERS),
        estimatedMinutes: lesson.estimatedMinutes,
        truncated: lesson.body.length > MAX_BODY_CHARACTERS,
      };
    },
  });
}
