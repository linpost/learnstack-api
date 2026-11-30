import { Injectable } from '@nestjs/common';
import { CoursesRepository } from './courses.repository.js';
import { CreateCourseInput } from './create-course.input.js';
import { Actor } from '~/features/auth/actor.js';
import { Course } from './course.schema.js';
import { Types } from 'mongoose';
import { canEditCourse, canViewCourse } from './course-access.js';
import {
  ForbiddenError,
  NotFoundError,
} from '~/platform/errors/domain-errors.js';
import { UpdateCourseInput } from './update-course.input.js';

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

  async update(
    id: Types.ObjectId,
    input: UpdateCourseInput,
    actor: Actor,
  ): Promise<Course> {
    const course = await this.findVisible(id, actor);
    if (!canEditCourse(course, actor)) {
      throw new ForbiddenError(
        'Only the course author or an admin can edit this course',
      );
    }
    const updated = await this.courses.update(id, {
      title: input.title,
      description: input.description,
    });
    if (!updated) throw new NotFoundError('Course not found');
    return updated;
  }
}
