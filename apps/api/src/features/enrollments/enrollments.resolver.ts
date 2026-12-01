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
import { ParseObjectIdPipe } from '~/platform/validation/parse-object-id.pipe.js';
import { NotFoundError } from '~/platform/errors/domain-errors.js';
import { Roles } from '~/features/auth/roles.decorator.js';
import { Role } from '~/features/users/role.js';
import { CurrentUser } from '~/features/auth/current-user.decorator.js';
import { Course } from '~/features/courses/course.schema.js';
import type { Actor } from '~/features/auth/actor.js';
import { Enrollment } from './enrollment.schema.js';
import { EnrollmentsService } from './enrollments.service.js';
import { EnrollmentConnection } from './enrollments.pages.js';
import {
  PageArgs,
  perPageComplexity,
} from '~/platform/graphql/pagination/page.args.js';
import { ConnectionOf } from '~/platform/graphql/pagination/connection.js';
import { RequestLoaders } from '~/platform/graphql/loaders/request-loaders.js';
import { Loaders } from '~/platform/graphql/loaders/loaders.decorator.js';
import { CourseLoaders } from '~/features/courses/course.loaders.js';

@Resolver(() => Enrollment)
export class EnrollmentsResolver {
  constructor(
    private readonly enrollments: EnrollmentsService,
    private readonly courseLoaders: CourseLoaders,
  ) {}

  @Roles(Role.LEARNER)
  @Mutation(() => Enrollment)
  enroll(
    @Args('courseId', { type: () => ID }, ParseObjectIdPipe)
    courseId: Types.ObjectId,
    @CurrentUser() actor: Actor,
  ): Promise<Enrollment> {
    return this.enrollments.enroll(courseId, actor);
  }

  @Query(() => EnrollmentConnection, { complexity: perPageComplexity })
  myEnrollments(
    @Args() args: PageArgs,
    @CurrentUser() actor: Actor,
  ): Promise<ConnectionOf<Enrollment>> {
    return this.enrollments.listMine(args, actor);
  }

  @Roles(Role.LEARNER)
  @Mutation(() => Enrollment)
  completeLesson(
    @Args('lessonId', { type: () => ID }, ParseObjectIdPipe)
    lessonId: Types.ObjectId,
    @CurrentUser() actor: Actor,
  ): Promise<Enrollment> {
    return this.enrollments.completeLesson(lessonId, actor);
  }

  @ResolveField(() => Course)
  async course(
    @Parent() enrollment: Enrollment,
    @Loaders() loaders: RequestLoaders,
  ): Promise<Course> {
    const course = await this.courseLoaders
      .byId(loaders)
      .load(enrollment.courseId);
    if (!course) throw new NotFoundError('Course not found');
    return course;
  }
}
