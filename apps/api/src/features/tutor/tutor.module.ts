import { Module } from '@nestjs/common';
import { CoursesModule } from '~/features/courses/courses.module.js';
import { LessonsModule } from '~/features/lessons/lessons.module.js';
import { LlmModule } from '~/platform/llm/llm.module.js';
import { TutorController } from './tutor.controller.js';
import { TutorService } from './tutor.service.js';
import { EnrollmentsModule } from '~/features/enrollments/enrollments.module.js';
import { TutorTools } from './tools/tutor-tools.js';

@Module({
  imports: [LessonsModule, CoursesModule, LlmModule, EnrollmentsModule],
  controllers: [TutorController],
  providers: [TutorService, TutorTools],
})
export class TutorModule {}
