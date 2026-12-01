import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from './course.schema.js';
import { UsersModule } from '~/features/users/users.module.js';
import { CoursesRepository } from './courses.repository.js';
import { CoursesResolver } from './courses.resolver.js';
import { CoursesService } from './courses.service.js';
import { CourseLoaders } from './course.loaders.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: Course.name,
        schema: CourseSchema,
      },
    ]),
    UsersModule,
  ],
  providers: [
    CoursesRepository,
    CoursesService,
    CoursesResolver,
    CourseLoaders,
  ],
  exports: [CoursesRepository, CoursesService, CourseLoaders],
})
export class CoursesModule {}
