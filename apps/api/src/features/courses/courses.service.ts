import { Injectable } from '@nestjs/common';
import { CoursesRepository } from './courses.repository.js';
import { CreateCourseInput } from './create-course.input.js';
import { Actor } from '~/features/auth/actor.js';
import { Course } from './course.schema.js';
import { Types } from 'mongoose';
import { canEditCourse, canViewCourse } from './course-access.js';
import {
  BadUserInputError,
  ForbiddenError,
  NotFoundError,
} from '~/platform/errors/domain-errors.js';
import { UpdateCourseInput } from './update-course.input.js';
import { CoursesArgs } from './courses.pages.js';
import {
  ConnectionOf,
  emptyConnection,
  pageRequest,
} from '~/platform/graphql/pagination/connection.js';
import { Role } from '~/features/users/role.js';
import { CourseStatus } from './course-status.js';

@Injectable()
export class CoursesService {
  constructor(private readonly courses: CoursesRepository) {}

  create(input: CreateCourseInput, actor: Actor): Promise<Course> {
    return this.courses.create({
      title: input.title,
      description: input.description ?? '',
      authorId: actor.userId,
    });
  }

  async findVisible(id: Types.ObjectId, actor: Actor): Promise<Course> {
    const course = await this.courses.findById(id);
    if (!course || !canViewCourse(course, actor)) {
      throw new NotFoundError('Course not found');
    }
    return course;
  }

  list(args: CoursesArgs, actor: Actor): Promise<ConnectionOf<Course>> {
    const page = pageRequest(args);
    if (actor.role !== Role.LEARNER)
      return this.courses.findPage(args.status, page);
    if (args.status === CourseStatus.DRAFT)
      return Promise.resolve(emptyConnection());
    return this.courses.findPage(CourseStatus.PUBLISHED, page);
  }

  async update(
    id: Types.ObjectId,
    input: UpdateCourseInput,
    actor: Actor,
  ): Promise<Course> {
    await this.findEditable(id, actor);
    const updated = await this.courses.update(id, {
      title: input.title,
      description: input.description,
    });
    if (!updated) throw new NotFoundError('Course not found');
    return updated;
  }

  async publish(id: Types.ObjectId, actor: Actor): Promise<Course> {
    const course = await this.findEditable(id, actor);
    if (course.lessonOrder.length === 0) {
      throw new BadUserInputError('Add at least one lesson before publishing');
    }
    return this.orNotFound(await this.courses.publish(id));
  }

  async reorderLessons(
    id: Types.ObjectId,
    lessonIds: Types.ObjectId[],
    actor: Actor,
  ): Promise<Course> {
    await this.findEditable(id, actor);
    const reordered = await this.courses.reorderLessons(id, lessonIds);
    if (!reordered) {
      throw new BadUserInputError(
        'lessonIds must list every lesson of the course exactly once',
      );
    }
    return reordered;
  }

  async findEditable(id: Types.ObjectId, actor: Actor): Promise<Course> {
    const course = await this.findVisible(id, actor);
    if (!canEditCourse(course, actor)) {
      throw new ForbiddenError(
        'Only the course author or an admin can edit this course',
      );
    }
    return course;
  }

  private orNotFound(course: Course | null): Course {
    if (!course) throw new NotFoundError('Course not found');
    return course;
  }
}
