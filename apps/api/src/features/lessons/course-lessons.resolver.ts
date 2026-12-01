import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Course } from '~/features/courses/course.schema.js';
import { Lesson } from './lesson.schema.js';
import { Loaders } from '~/platform/graphql/loaders/loaders.decorator.js';
import { RequestLoaders } from '~/platform/graphql/loaders/request-loaders.js';
import { LessonLoaders } from './lesson.loaders.js';

const ESTIMATED_LESSONS_PER_COURSE = 10;

@Resolver(() => Course)
export class CourseLessonsResolver {
  constructor(private readonly lessonLoaders: LessonLoaders) {}

  @ResolveField(() => [Lesson], {
    complexity: ({ childComplexity }) =>
      ESTIMATED_LESSONS_PER_COURSE * childComplexity,
  })
  async lessons(
    @Parent() course: Course,
    @Loaders() loaders: RequestLoaders,
  ): Promise<Lesson[]> {
    const loader = this.lessonLoaders.byId(loaders);
    const lessons = await Promise.all(
      course.lessonOrder.map(id => loader.load(id)),
    );
    return lessons.filter(lesson => lesson !== null);
  }
}
