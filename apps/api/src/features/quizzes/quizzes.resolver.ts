import { Args, ID, Mutation, Resolver } from '@nestjs/graphql';
import { Types } from 'mongoose';
import type { Actor } from '~/features/auth/actor.js';
import { CurrentUser } from '~/features/auth/current-user.decorator.js';
import { Roles } from '~/features/auth/roles.decorator.js';
import { Role } from '~/features/users/role.js';
import { ParseObjectIdPipe } from '~/platform/validation/parse-object-id.pipe.js';
import { Quiz } from './quiz.schema.js';
import { QuizzesService } from './quizzes.service.js';

@Resolver(() => Quiz)
export class QuizzesResolver {
  constructor(private readonly quizzes: QuizzesService) {}

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Mutation(() => Quiz)
  generateQuiz(
    @Args('lessonId', { type: () => ID }, ParseObjectIdPipe)
    lessonId: Types.ObjectId,
    @CurrentUser() actor: Actor,
  ): Promise<Quiz> {
    return this.quizzes.generate(lessonId, actor);
  }
}
