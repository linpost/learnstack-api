import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { NewUser, User, UserRecord } from './user.schema.js';
import { Model, Types } from 'mongoose';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

@Injectable()
export class UsersRepository {
  constructor(@InjectModel(User.name) private readonly users: Model<User>) {}

  async create(input: NewUser): Promise<UserRecord> {
    const created = await this.users.create(input);
    const { passwordHash: _hidden, ...record } = created.toObject();
    return record;
  }

  findById(id: Types.ObjectId): Promise<UserRecord | null> {
    return this.users.findById(id).lean().exec();
  }

  findByIds(ids: readonly Types.ObjectId[]): Promise<UserRecord[]> {
    return this.users
      .find({ _id: { $in: ids } })
      .lean()
      .exec();
  }

  findCredentialsByEmail(email: string): Promise<User | null> {
    return this.users
      .findOne({ email: normalizeEmail(email) })
      .select('+passwordHash')
      .lean()
      .exec();
  }
}
