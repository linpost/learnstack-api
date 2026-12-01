import {
  Args,
  ID,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { Types } from 'mongoose';
import { Lesson } from './lesson.schema.js';
import { LessonsService } from './lessons.service.js';
import { CurrentUser } from '~/features/auth/current-user.decorator.js';
import { ParseObjectIdPipe } from '~/platform/validation/parse-object-id.pipe.js';
import type { Actor } from '~/features/auth/actor.js';
import { Roles } from '~/features/auth/roles.decorator.js';
import { Role } from '~/features/users/role.js';
import { Course } from '~/features/courses/course.schema.js';
import { NotFoundError } from '~/platform/errors/domain-errors.js';
import { CreateLessonInput } from './create-lesson.input.js';
import { UpdateLessonInput } from './update-lesson.input.js';
import { CourseLoaders } from '~/features/courses/course.loaders.js';
import { Loaders } from '~/platform/graphql/loaders/loaders.decorator.js';
import { RequestLoaders } from '~/platform/graphql/loaders/request-loaders.js';

@Resolver(() => Lesson)
export class LessonsResolver {
  constructor(
    private readonly lessons: LessonsService,
    private readonly courseLoaders: CourseLoaders,
  ) {}

  @Query(() => Lesson, { nullable: true })
  lesson(
    @Args('id', { type: () => ID }, ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() actor: Actor,
  ): Promise<Lesson> {
    return this.lessons.findVisible(id, actor);
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Mutation(() => Lesson)
  createLesson(
    @Args('input') input: CreateLessonInput,
    @CurrentUser() actor: Actor,
  ): Promise<Lesson> {
    return this.lessons.create(input, actor);
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Mutation(() => Lesson)
  updateLesson(
    @Args('id', { type: () => ID }, ParseObjectIdPipe) id: Types.ObjectId,
    @Args('input') input: UpdateLessonInput,
    @CurrentUser() actor: Actor,
  ): Promise<Lesson> {
    return this.lessons.update(id, input, actor);
  }

  @ResolveField(() => Course)
  async course(
    @Parent() lesson: Lesson,
    @Loaders() loaders: RequestLoaders,
  ): Promise<Course> {
    const course = await this.courseLoaders.byId(loaders).load(lesson.courseId);
    if (!course) throw new NotFoundError('Course not found');
    return course;
  }
}
