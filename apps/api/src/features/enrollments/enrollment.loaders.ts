import type { Types } from 'mongoose';
import { Injectable } from '@nestjs/common';
import type DataLoader from 'dataloader';
import {
  inKeyOrder,
  LoaderKey,
  type RequestLoaders,
} from '~/platform/graphql/loaders/request-loaders.js';
import type { Actor } from '~/features/auth/actor.js';
import type { Enrollment } from './enrollment.schema.js';
import { EnrollmentsRepository } from './enrollments.repository.js';

const MY_ENROLLMENT_BY_COURSE = new LoaderKey<
  Types.ObjectId,
  Enrollment | null
>('myEnrollmentByCourse');

@Injectable()
export class EnrollmentLoaders {
  constructor(private readonly enrollments: EnrollmentsRepository) {}

  // Keyed by course alone: loaders live for one request, and a request has one actor.
  mineByCourse(
    loaders: RequestLoaders,
    actor: Actor,
  ): DataLoader<Types.ObjectId, Enrollment | null, string> {
    return loaders.get(MY_ENROLLMENT_BY_COURSE, async courseIds =>
      inKeyOrder(
        courseIds,
        await this.enrollments.findForUser(courseIds, actor.userId),
        enrollment => enrollment.courseId,
      ),
    );
  }
}
