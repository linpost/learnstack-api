import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '~/features/auth/current-user.decorator.js';
import type { Actor } from '~/features/auth/actor.js';
import { Lesson } from '~/features/lessons/lesson.schema.js';
import { LessonProgress } from './lesson-progress.model.js';
import { EnrollmentLoaders } from './enrollment.loaders.js';
import { RequestLoaders } from '~/platform/graphql/loaders/request-loaders.js';
import { Loaders } from '~/platform/graphql/loaders/loaders.decorator.js';

@Resolver(() => Lesson)
export class LessonProgressResolver {
  constructor(private readonly enrollmentLoaders: EnrollmentLoaders) {}

  @ResolveField(() => LessonProgress, { nullable: true })
  async myProgress(
    @Parent() lesson: Lesson,
    @CurrentUser() actor: Actor,
    @Loaders() loaders: RequestLoaders,
  ): Promise<LessonProgress | null> {
    const enrollment = await this.enrollmentLoaders
      .mineByCourse(loaders, actor)
      .load(lesson.courseId);
    if (!enrollment) return null;
    return {
      completed: enrollment.completedLessonIds.some(id =>
        id.equals(lesson._id),
      ),
    };
  }
}
