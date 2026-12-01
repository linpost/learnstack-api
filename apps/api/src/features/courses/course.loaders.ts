import { Injectable } from '@nestjs/common';
import type DataLoader from 'dataloader';
import type { Types } from 'mongoose';
import {
  inKeyOrder,
  LoaderKey,
  type RequestLoaders,
} from '~/platform/graphql/loaders/request-loaders.js';
import { Course } from './course.schema.js';
import { CoursesRepository } from './courses.repository.js';

const COURSE_BY_ID = new LoaderKey<Types.ObjectId, Course | null>('courseById');

@Injectable()
export class CourseLoaders {
  constructor(private readonly courses: CoursesRepository) {}

  byId(
    loaders: RequestLoaders,
  ): DataLoader<Types.ObjectId, Course | null, string> {
    return loaders.get(COURSE_BY_ID, async ids =>
      inKeyOrder(ids, await this.courses.findByIds(ids), course => course._id),
    );
  }
}
