import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Course } from '~/features/courses/course.schema.js';
import { LessonsRepository } from './lessons.repository.js';
import { Lesson } from './lesson.schema.js';

@Resolver(() => Course)
export class CourseLessonsResolver {
  constructor(private readonly lessonsRepo: LessonsRepository) {}

  @ResolveField(() => [Lesson])
  async lessons(@Parent() course: Course): Promise<Lesson[]> {
    const lessons = await this.lessonsRepo.findByIds(course.lessonOrder);
    const position = new Map(
      course.lessonOrder.map((id, index) => [id.toHexString(), index]),
    );
    return lessons.sort(
      (a, b) =>
        (position.get(a._id.toHexString()) ?? 0) -
        (position.get(b._id.toHexString()) ?? 0),
    );
  }
}
