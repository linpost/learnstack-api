import { Injectable } from '@nestjs/common';
import { EnrollmentsService } from '~/features/enrollments/enrollments.service.js';
import { LessonsService } from '~/features/lessons/lessons.service.js';
import { getLearnerProgressTool } from './get-learner-progress.tool.js';
import { getLessonContentTool } from './get-lesson-content.tool.js';
import { searchCourseLessonsTool } from './search-course-lessons.tool.js';
import { Toolbox } from './toolbox.js';
import type { TutorTool, TutorToolContext } from './tutor-tool.js';

@Injectable()
export class TutorTools {
  private readonly tools: TutorTool[];

  constructor(lessons: LessonsService, enrollments: EnrollmentsService) {
    // get_lesson_content goes first. The mock provider calls the first tool when not told otherwise.
    this.tools = [
      getLessonContentTool(lessons),
      getLearnerProgressTool(enrollments),
      searchCourseLessonsTool(lessons),
    ];
  }

  for(context: TutorToolContext): Toolbox {
    return new Toolbox(this.tools, context);
  }
}
