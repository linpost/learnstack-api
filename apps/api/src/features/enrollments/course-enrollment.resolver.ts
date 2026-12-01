import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '~/features/auth/current-user.decorator.js';
import { Course } from '~/features/courses/course.schema.js';
import type { Actor } from '~/features/auth/actor.js';
import { EnrollmentsService } from './enrollments.service.js';
import { Enrollment } from './enrollment.schema.js';

@Resolver(() => Course)
export class CourseEnrollmentResolver {
  constructor(private readonly enrollments: EnrollmentsService) {}

  @ResolveField(() => Enrollment, { nullable: true })
  myEnrollment(
    @Parent() course: Course,
    @CurrentUser() actor: Actor,
  ): Promise<Enrollment | null> {
    return this.enrollments.findMine(course._id, actor);
  }
}
