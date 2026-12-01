import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '~/features/auth/current-user.decorator.js';
import type { Actor } from '~/features/auth/actor.js';
import { Lesson } from '~/features/lessons/lesson.schema.js';
import { LessonProgress } from './lesson-progress.model.js';
import { EnrollmentsService } from './enrollments.service.js';

@Resolver(() => Lesson)
export class LessonProgressResolver {
  constructor(private readonly enrollments: EnrollmentsService) {}

  @ResolveField(() => LessonProgress, { nullable: true })
  async myProgress(
    @Parent() lesson: Lesson,
    @CurrentUser() actor: Actor,
  ): Promise<LessonProgress | null> {
    const enrollment = await this.enrollments.findMine(lesson.courseId, actor);
    if (!enrollment) return null;
    return {
      completed: enrollment.completedLessonIds.some(id =>
        id.equals(lesson._id),
      ),
    };
  }
}
