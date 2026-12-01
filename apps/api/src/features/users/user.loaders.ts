import { Injectable } from '@nestjs/common';
import type DataLoader from 'dataloader';
import type { Types } from 'mongoose';
import {
  inKeyOrder,
  LoaderKey,
  type RequestLoaders,
} from '~/platform/graphql/loaders/request-loaders.js';
import type { UserRecord } from './user.schema.js';
import { UsersRepository } from './users.repository.js';

const USER_BY_ID = new LoaderKey<Types.ObjectId, UserRecord | null>('userById');

@Injectable()
export class UserLoaders {
  constructor(private readonly users: UsersRepository) {}

  byId(
    loaders: RequestLoaders,
  ): DataLoader<Types.ObjectId, UserRecord | null, string> {
    return loaders.get(USER_BY_ID, async ids =>
      inKeyOrder(ids, await this.users.findByIds(ids), user => user._id),
    );
  }
}
