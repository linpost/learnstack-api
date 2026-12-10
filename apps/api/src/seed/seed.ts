import type { INestApplicationContext } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection, Types } from 'mongoose';
import type { Actor } from '~/features/auth/actor.js';
import { AuthService } from '~/features/auth/auth.service.js';
import { PasswordHasher } from '~/features/auth/password-hasher.js';
import type { Course } from '~/features/courses/course.schema.js';
import { CoursesService } from '~/features/courses/courses.service.js';
import { EnrollmentsService } from '~/features/enrollments/enrollments.service.js';
import type { Lesson } from '~/features/lessons/lesson.schema.js';
import { LessonsService } from '~/features/lessons/lessons.service.js';
import { Organization } from '~/features/organizations/organization.schema.js';
import { Role } from '~/features/users/role.js';
import { UsersRepository } from '~/features/users/users.repository.js';
import { AppConfig } from '~/platform/config/app-config.js';
import { TenantContext } from '~/platform/tenancy/tenant-context.js';
import {
  SEED_ORGANIZATIONS,
  SEED_PASSWORD,
  type SeedCourse,
  type SeedOrganization,
} from './seed-data.js';

export interface SeededMember {
  email: string;
  role: Role;
}

export interface SeededOrganization {
  slug: string;
  members: SeededMember[];
  firstLessonId: string;
}

const MEMBERS: Array<{ handle: string; name: string; role: Role }> = [
  { handle: 'instructor', name: 'Ines Instructor', role: Role.INSTRUCTOR },
  { handle: 'instructor2', name: 'Ivan Instructor', role: Role.INSTRUCTOR },
  { handle: 'learner', name: 'Lea Learner', role: Role.LEARNER },
  { handle: 'learner2', name: 'Liam Learner', role: Role.LEARNER },
];

export async function seed(
  app: INestApplicationContext,
): Promise<SeededOrganization[]> {
  if (app.get(AppConfig).get('NODE_ENV') === 'production') {
    throw new Error('Refusing to seed a production database');
  }
  await removeSeedOrganizations(
    app.get<Connection>(getConnectionToken()),
    SEED_ORGANIZATIONS.map(organization => organization.slug),
  );
  const seeded: SeededOrganization[] = [];
  for (const organization of SEED_ORGANIZATIONS) {
    seeded.push(await seedOrganization(app, organization));
  }
  return seeded;
}

async function removeSeedOrganizations(
  connection: Connection,
  slugs: string[],
): Promise<void> {
  await TenantContext.runAsSystem(
    'seed: reset the seed organizations',
    async () => {
      const organizations = connection.model<Organization>(Organization.name);
      const existing = await organizations
        .find({ slug: { $in: slugs } })
        .select({ _id: 1 })
        .lean()
        .exec();
      const orgIds = existing.map(organization => organization._id);
      if (orgIds.length === 0) return;
      for (const model of Object.values(connection.models)) {
        if (model.schema.pathType('orgId') === 'real') {
          await model.deleteMany({ orgId: { $in: orgIds } }).exec();
        }
      }
      await organizations.deleteMany({ _id: { $in: orgIds } }).exec();
    },
  );
}

async function seedOrganization(
  app: INestApplicationContext,
  { name, slug, courses }: SeedOrganization,
): Promise<SeededOrganization> {
  const adminEmail = `admin@${slug}.test`;
  const { organization } = await app.get(AuthService).signUp({
    orgName: name,
    orgSlug: slug,
    name: 'Ada Admin',
    email: adminEmail,
    password: SEED_PASSWORD,
  });
  const orgId = organization._id;
  return TenantContext.run({ kind: 'tenant', orgId }, async () => {
    const passwordHash = await app.get(PasswordHasher).hash(SEED_PASSWORD);
    const users = app.get(UsersRepository);
    const actors = new Map<string, Actor>();
    for (const member of MEMBERS) {
      const user = await users.create({
        email: `${member.handle}@${slug}.test`,
        name: member.name,
        role: member.role,
        passwordHash,
      });
      actors.set(member.handle, { userId: user._id, orgId, role: member.role });
    }
    const instructor = required(actors.get('instructor'));
    const learner = required(actors.get('learner'));
    const created = [];
    for (const course of courses) {
      created.push(await seedCourse(app, course, instructor));
    }
    const published = required(created.find(({ course }) => course.published));
    const [firstLesson] = published.lessons;
    const firstLessonId = required(firstLesson)._id;
    await enrollWithFirstLessonDone(app, published.id, firstLessonId, learner);
    return {
      slug,
      members: [
        { email: adminEmail, role: Role.ADMIN },
        ...MEMBERS.map(member => ({
          email: `${member.handle}@${slug}.test`,
          role: member.role,
        })),
      ],
      firstLessonId: firstLessonId.toHexString(),
    };
  });
}

async function seedCourse(
  app: INestApplicationContext,
  course: SeedCourse,
  author: Actor,
): Promise<{ course: SeedCourse; id: Types.ObjectId; lessons: Lesson[] }> {
  const courses = app.get(CoursesService);
  const created: Course = await courses.create(
    { title: course.title, description: course.description },
    author,
  );
  const lessons: Lesson[] = [];
  for (const lesson of course.lessons) {
    lessons.push(
      await app
        .get(LessonsService)
        .create({ courseId: created._id.toHexString(), ...lesson }, author),
    );
  }
  if (course.published) await courses.publish(created._id, author);
  return { course, id: created._id, lessons };
}

async function enrollWithFirstLessonDone(
  app: INestApplicationContext,
  courseId: Types.ObjectId,
  lessonId: Types.ObjectId,
  learner: Actor,
): Promise<void> {
  const enrollments = app.get(EnrollmentsService);
  await enrollments.enroll(courseId, learner);
  await enrollments.completeLesson(lessonId, learner);
}

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Seed data is incomplete');
  return value;
}
