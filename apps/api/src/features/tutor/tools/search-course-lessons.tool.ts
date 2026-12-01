import { z } from 'zod';
import type { LessonsService } from '~/features/lessons/lessons.service.js';
import { snippetAround } from './snippet.js';
import { defineTool, type TutorTool } from './tutor-tool.js';

const MAX_RESULTS = 5;

export function searchCourseLessonsTool(lessons: LessonsService): TutorTool {
  return defineTool({
    name: 'search_course_lessons',
    description:
      'Search the lessons of the current course by title and body. Returns up to 5 matches with a short snippet each.',
    parameters: z.object({
      query: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .describe('Text to look for, matched case-insensitively'),
    }),
    async run({ query }, context) {
      const matches = await lessons.searchInCourse(
        context.courseId,
        query,
        context.actor,
        MAX_RESULTS,
      );
      return {
        results: matches.map(lesson => ({
          lessonId: lesson._id.toHexString(),
          title: lesson.title,
          snippet: snippetAround(lesson.body, query),
        })),
      };
    },
  });
}
