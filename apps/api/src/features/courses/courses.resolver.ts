import {
  Args,
  ID,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { Course } from './course.schema.js';
import { CoursesService } from './courses.service.js';
import { ParseObjectIdPipe } from '~/platform/validation/parse-object-id.pipe.js';
import { Types } from 'mongoose';
import type { Actor } from '~/features/auth/actor.js';
import { CurrentUser } from '~/features/auth/current-user.decorator.js';
import { Roles } from '~/features/auth/roles.decorator.js';
import { Role } from '~/features/users/role.js';
import { CreateCourseInput } from './create-course.input.js';
import { UpdateCourseInput } from './update-course.input.js';
import { User, UserRecord } from '~/features/users/user.schema.js';
import { NotFoundError } from '~/platform/errors/domain-errors.js';
import { ReorderLessonsInput } from './reorder-lessons.input.js';
import { ConnectionOf } from '~/platform/graphql/pagination/connection.js';
import { CourseConnection, CoursesArgs } from './courses.pages.js';
import { RequestLoaders } from '~/platform/graphql/loaders/request-loaders.js';
import { Loaders } from '~/platform/graphql/loaders/loaders.decorator.js';
import { UserLoaders } from '~/features/users/user.loaders.js';
import { perPageComplexity } from '~/platform/graphql/pagination/page.args.js';

@Resolver(() => Course)
export class CoursesResolver {
  constructor(
    private readonly coursesService: CoursesService,
    private readonly userLoaders: UserLoaders,
  ) {}

  @Query(() => Course, { nullable: true })
  course(
    @Args('id', { type: () => ID }, ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() actor: Actor,
  ): Promise<Course> {
    return this.coursesService.findVisible(id, actor);
  }

  @Query(() => CourseConnection, { complexity: perPageComplexity })
  courses(
    @Args() args: CoursesArgs,
    @CurrentUser() actor: Actor,
  ): Promise<ConnectionOf<Course>> {
    return this.coursesService.list(args, actor);
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Mutation(() => Course)
  createCourse(
    @Args('input') input: CreateCourseInput,
    @CurrentUser() actor: Actor,
  ): Promise<Course> {
    return this.coursesService.create(input, actor);
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Mutation(() => Course)
  updateCourse(
    @Args('id', { type: () => ID }, ParseObjectIdPipe) id: Types.ObjectId,
    @Args('input') input: UpdateCourseInput,
    @CurrentUser() actor: Actor,
  ): Promise<Course> {
    return this.coursesService.update(id, input, actor);
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Mutation(() => Course)
  publishCourse(
    @Args('id', { type: () => ID }, ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() actor: Actor,
  ): Promise<Course> {
    return this.coursesService.publish(id, actor);
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Mutation(() => Course)
  reorderLessons(
    @Args('input') input: ReorderLessonsInput,
    @CurrentUser() actor: Actor,
  ): Promise<Course> {
    return this.coursesService.reorderLessons(
      new Types.ObjectId(input.courseId),
      input.lessonIds.map(id => new Types.ObjectId(id)),
      actor,
    );
  }

  @ResolveField(() => User)
  async author(
    @Parent() course: Course,
    @Loaders() loaders: RequestLoaders,
  ): Promise<UserRecord> {
    const author = await this.userLoaders.byId(loaders).load(course.authorId);
    if (!author) throw new NotFoundError('Author not found');
    return author;
  }
}
