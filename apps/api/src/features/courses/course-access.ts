import type { Actor } from '~/features/auth/actor.js';
import { Role } from '~/features/users/role.js';
import { CourseStatus } from './course-status.js';
import type { Course } from './course.schema.js';

export function canViewCourse(
  course: Pick<Course, 'status'>,
  actor: Actor,
): boolean {
  return (
    course.status === CourseStatus.PUBLISHED || actor.role !== Role.LEARNER
  );
}

export function canEditCourse(
  course: Pick<Course, 'authorId'>,
  actor: Actor,
): boolean {
  return (
    actor.role === Role.ADMIN ||
    (actor.role === Role.INSTRUCTOR && course.authorId.equals(actor.userId))
  );
}
