import { Types } from 'mongoose';
import type { Actor } from '~/features/auth/actor.js';
import { Role } from '~/features/users/role.js';
import { canEditCourse, canViewCourse } from './course-access.js';
import { CourseStatus } from './course-status.js';

const author = new Types.ObjectId();

function actor(role: Role, userId = new Types.ObjectId()): Actor {
  return { userId, orgId: new Types.ObjectId(), role };
}

describe('canViewCourse', () => {
  it.each([
    [Role.LEARNER, CourseStatus.PUBLISHED, true],
    [Role.LEARNER, CourseStatus.DRAFT, false],
    [Role.INSTRUCTOR, CourseStatus.DRAFT, true],
    [Role.ADMIN, CourseStatus.DRAFT, true],
  ])('%s viewing a %s course: %s', (role, status, expected) => {
    expect(canViewCourse({ status }, actor(role))).toBe(expected);
  });
});

describe('canEditCourse', () => {
  it.each([
    ['the authoring instructor', actor(Role.INSTRUCTOR, author), true],
    ['another instructor', actor(Role.INSTRUCTOR), false],
    ['an admin', actor(Role.ADMIN), true],
    ['a learner, even as the author id', actor(Role.LEARNER, author), false],
  ])('%s: %s', (_label, who, expected) => {
    expect(canEditCourse({ authorId: author }, who)).toBe(expected);
  });

  it('compares author ids by value, not by instance', () => {
    const sameAuthor = actor(
      Role.INSTRUCTOR,
      new Types.ObjectId(author.toHexString()),
    );

    expect(canEditCourse({ authorId: author }, sameAuthor)).toBe(true);
  });
});
