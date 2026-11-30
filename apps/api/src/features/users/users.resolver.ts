import { Query, Resolver } from '@nestjs/graphql';
import { User, UserRecord } from './user.schema.js';
import { UsersRepository } from './users.repository.js';
import { CurrentUser } from '~/features/auth/current-user.decorator.js';
import type { Actor } from '~/features/auth/actor.js';
import { NotFoundException } from '@nestjs/common';

@Resolver(() => User)
export class UsersResolver {
  constructor(private readonly users: UsersRepository) {}

  @Query(() => User)
  async me(@CurrentUser() actor: Actor): Promise<UserRecord> {
    const user = await this.users.findById(actor.userId);
    if (!user) throw new NotFoundException('User not found');
    return user;
  }
}
