import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CoursesModule } from '~/features/courses/courses.module.js';
import { LessonsModule } from '~/features/lessons/lessons.module.js';
import { EnrollmentsRepository } from './enrollments.repository.js';
import { EnrollmentsService } from './enrollments.service.js';
import { CourseEnrollmentResolver } from './course-enrollment.resolver.js';
import { LessonProgressResolver } from './lesson-progress.resolver.js';
import { EnrollmentsResolver } from './enrollments.resolver.js';
import { Enrollment, EnrollmentSchema } from './enrollment.schema.js';
import { EnrollmentLoaders } from './enrollment.loaders.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: Enrollment.name,
        schema: EnrollmentSchema,
      },
    ]),
    CoursesModule,
    LessonsModule,
  ],
  providers: [
    EnrollmentsRepository,
    EnrollmentsService,
    EnrollmentsResolver,
    CourseEnrollmentResolver,
    LessonProgressResolver,
    EnrollmentLoaders,
  ],
  exports: [EnrollmentsService],
})
export class EnrollmentsModule {}
