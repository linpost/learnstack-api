import { Module } from '@nestjs/common';
import { CoursesModule } from '~/features/courses/courses.module.js';
import { LessonsModule } from '~/features/lessons/lessons.module.js';
import { LlmModule } from '~/platform/llm/llm.module.js';
import { TutorController } from './tutor.controller.js';
import { TutorService } from './tutor.service.js';

@Module({
  imports: [LessonsModule, CoursesModule, LlmModule],
  controllers: [TutorController],
  providers: [TutorService],
})
export class TutorModule {}
