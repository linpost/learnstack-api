import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '~/features/auth/current-user.decorator.js';
import { Course } from '~/features/courses/course.schema.js';
import type { Actor } from '~/features/auth/actor.js';
import { EnrollmentsService } from './enrollments.service.js';
import { Enrollment } from './enrollment.schema.js';
import { CourseStats } from './course-stats.model.js';
import { EnrollmentLoaders } from './enrollment.loaders.js';
import { RequestLoaders } from '~/platform/graphql/loaders/request-loaders.js';
import { Loaders } from '~/platform/graphql/loaders/loaders.decorator.js';

const STATS_COMPLEXITY = 10;

@Resolver(() => Course)
export class CourseEnrollmentResolver {
  constructor(
    private readonly enrollments: EnrollmentsService,
    private readonly enrollmentLoaders: EnrollmentLoaders,
  ) {}

  @ResolveField(() => Enrollment, { nullable: true })
  myEnrollment(
    @Parent() course: Course,
    @CurrentUser() actor: Actor,
    @Loaders() loaders: RequestLoaders,
  ): Promise<Enrollment | null> {
    return this.enrollmentLoaders.mineByCourse(loaders, actor).load(course._id);
  }

  @ResolveField(() => CourseStats, { complexity: STATS_COMPLEXITY })
  stats(@Parent() course: Course): Promise<CourseStats> {
    return this.enrollments.statsFor(course);
  }
}
