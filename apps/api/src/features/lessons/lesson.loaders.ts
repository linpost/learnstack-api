import { Injectable } from '@nestjs/common';
import type DataLoader from 'dataloader';
import type { Types } from 'mongoose';
import {
  inKeyOrder,
  LoaderKey,
  type RequestLoaders,
} from '~/platform/graphql/loaders/request-loaders.js';
import { Lesson } from './lesson.schema.js';
import { LessonsRepository } from './lessons.repository.js';

const LESSON_BY_ID = new LoaderKey<Types.ObjectId, Lesson | null>('lessonById');

@Injectable()
export class LessonLoaders {
  constructor(private readonly lessons: LessonsRepository) {}

  byId(
    loaders: RequestLoaders,
  ): DataLoader<Types.ObjectId, Lesson | null, string> {
    return loaders.get(LESSON_BY_ID, async ids =>
      inKeyOrder(ids, await this.lessons.findByIds(ids), lesson => lesson._id),
    );
  }
}
