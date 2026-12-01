import { z } from 'zod';
import type { EnrollmentsService } from '~/features/enrollments/enrollments.service.js';
import {
  defineTool,
  objectIdArgument,
  objectIdOr,
  type TutorTool,
} from './tutor-tool.js';

export function getLearnerProgressTool(
  enrollments: EnrollmentsService,
): TutorTool {
  return defineTool({
    name: 'get_learner_progress',
    description:
      "The learner's progress in a course: whether they are enrolled and which lessons they completed. Uses the current course unless courseId is given.",
    parameters: z.object({
      courseId: objectIdArgument
        .optional()
        .describe('Defaults to the current course'),
    }),
    async run({ courseId }, context) {
      const progress = await enrollments.progressFor(
        objectIdOr(courseId, context.courseId),
        context.actor,
      );
      return {
        enrolled: progress.enrolled,
        completedLessons: progress.completedLessonIds.length,
        totalLessons: progress.totalLessons,
        completedLessonIds: progress.completedLessonIds.map(id =>
          id.toHexString(),
        ),
      };
    },
  });
}
