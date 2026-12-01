import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { LessonsRepository } from './lessons.repository.js';
import { LessonsService } from './lessons.service.js';
import { LessonsResolver } from './lessons.resolver.js';
import { CourseLessonsResolver } from './course-lessons.resolver.js';
import { Lesson, LessonSchema } from './lesson.schema.js';
import { CoursesModule } from '~/features/courses/courses.module.js';
import { LessonLoaders } from './lesson.loaders.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: Lesson.name,
        schema: LessonSchema,
      },
    ]),
    CoursesModule,
  ],
  providers: [
    LessonsRepository,
    LessonsService,
    LessonsResolver,
    CourseLessonsResolver,
    LessonLoaders,
  ],
  exports: [LessonsService],
})
export class LessonsModule {}
