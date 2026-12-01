import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { CoursesService } from '~/features/courses/courses.service.js';
import { LessonsService } from '~/features/lessons/lessons.service.js';
import { Actor } from '~/features/auth/actor.js';
import { CourseStatus } from '~/features/courses/course-status.js';
import { BadUserInputError } from '~/platform/errors/domain-errors.js';
import { Course } from '~/features/courses/course.schema.js';
import { Enrollment } from './enrollment.schema.js';
import { EnrollmentsRepository } from './enrollments.repository.js';
import { CourseStats } from './course-stats.model.js';
import {
  ConnectionOf,
  pageRequest,
} from '~/platform/graphql/pagination/connection.js';
import { PageArgs } from '~/platform/graphql/pagination/page.args.js';

export interface LearnerProgress {
  enrolled: boolean;
  completedLessonIds: Types.ObjectId[];
  totalLessons: number;
}

@Injectable()
export class EnrollmentsService {
  constructor(
    private readonly enrollments: EnrollmentsRepository,
    private readonly courses: CoursesService,
    private readonly lessons: LessonsService,
  ) {}

  async enroll(courseId: Types.ObjectId, actor: Actor): Promise<Enrollment> {
    const course = await this.courses.findVisible(courseId, actor);
    if (course.status !== CourseStatus.PUBLISHED) {
      throw new BadUserInputError('Only published courses accept enrollments');
    }
    return this.enrollments.enroll(courseId, actor.userId);
  }

  async completeLesson(
    lessonId: Types.ObjectId,
    actor: Actor,
  ): Promise<Enrollment> {
    const lesson = await this.lessons.findVisible(lessonId, actor);
    const enrollment = await this.enrollments.completeLesson(
      lesson.courseId,
      actor.userId,
      lesson._id,
    );
    if (!enrollment) {
      throw new BadUserInputError(
        'Enroll in the course before completing its lessons',
      );
    }
    return enrollment;
  }

  async progressFor(
    courseId: Types.ObjectId,
    actor: Actor,
  ): Promise<LearnerProgress> {
    const course = await this.courses.findVisible(courseId, actor);
    const [enrollment] = await this.enrollments.findForUser(
      [courseId],
      actor.userId,
    );
    const lessonIds = new Set(course.lessonOrder.map(id => id.toHexString()));
    return {
      enrolled: enrollment !== undefined,
      completedLessonIds:
        enrollment?.completedLessonIds.filter(id =>
          lessonIds.has(id.toHexString()),
        ) ?? [],
      totalLessons: course.lessonOrder.length,
    };
  }

  listMine(args: PageArgs, actor: Actor): Promise<ConnectionOf<Enrollment>> {
    return this.enrollments.findPageForUser(actor.userId, pageRequest(args));
  }

  statsFor(course: Course): Promise<CourseStats> {
    return this.enrollments.statsForCourse(course._id, course.lessonOrder);
  }
}
