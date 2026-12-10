import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { type Connection, Types } from 'mongoose';
import { LessonsRepository } from './lessons.repository.js';
import { CoursesService } from '~/features/courses/courses.service.js';
import { CoursesRepository } from '~/features/courses/courses.repository.js';
import { Actor } from '~/features/auth/actor.js';
import { Lesson } from './lesson.schema.js';
import {
  BadUserInputError,
  NotFoundError,
} from '~/platform/errors/domain-errors.js';
import { MAX_LESSONS_PER_COURSE } from '~/features/courses/course.limits.js';
import { UpdateLessonInput } from './update-lesson.input.js';
import { CreateLessonInput } from './create-lesson.input.js';

@Injectable()
export class LessonsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly lessons: LessonsRepository,
    private readonly courses: CoursesService,
    private readonly coursesRepository: CoursesRepository,
  ) {}

  async findVisible(id: Types.ObjectId, actor: Actor): Promise<Lesson> {
    const lesson = await this.lessons.findById(id);
    if (!lesson) throw new NotFoundError('Lesson not found');
    await this.courses.findVisible(lesson.courseId, actor);
    return lesson;
  }

  async findEditable(id: Types.ObjectId, actor: Actor): Promise<Lesson> {
    const lesson = await this.lessons.findById(id);
    if (!lesson) throw new NotFoundError('Lesson not found');
    await this.courses.findEditable(lesson.courseId, actor);
    return lesson;
  }

  async searchInCourse(
    courseId: Types.ObjectId,
    text: string,
    actor: Actor,
    limit: number,
  ): Promise<Lesson[]> {
    const course = await this.courses.findVisible(courseId, actor);
    const matches = await this.lessons.findMatchingInCourse(courseId, text);
    const position = new Map(
      course.lessonOrder.map((id, index) => [id.toHexString(), index]),
    );
    const order = (lesson: Lesson): number =>
      position.get(lesson._id.toHexString()) ?? Number.MAX_SAFE_INTEGER;
    return matches.sort((a, b) => order(a) - order(b)).slice(0, limit);
  }

  async create(input: CreateLessonInput, actor: Actor): Promise<Lesson> {
    const courseId = new Types.ObjectId(input.courseId);
    await this.courses.findEditable(courseId, actor);
    return this.connection.transaction(async () => {
      const lesson = await this.lessons.create({
        courseId,
        title: input.title,
        body: input.body,
        estimatedMinutes: input.estimatedMinutes,
      });
      const course = await this.coursesRepository.appendLesson(
        courseId,
        lesson._id,
        MAX_LESSONS_PER_COURSE,
      );
      if (!course) {
        throw new BadUserInputError(
          `A course can have at most ${MAX_LESSONS_PER_COURSE} lessons`,
        );
      }
      return lesson;
    });
  }

  async update(
    id: Types.ObjectId,
    input: UpdateLessonInput,
    actor: Actor,
  ): Promise<Lesson> {
    await this.findEditable(id, actor);
    const updated = await this.lessons.update(id, {
      title: input.title,
      body: input.body,
      estimatedMinutes: input.estimatedMinutes,
    });
    if (!updated) throw new NotFoundError('Lesson not found');
    return updated;
  }
}
