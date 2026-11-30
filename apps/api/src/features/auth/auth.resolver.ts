import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { AuthPayload } from './auth-payload.model.js';
import { AuthService } from './auth.service.js';
import { LoginInput } from './login.input.js';
import { SignUpInput } from './sign-up.input.js';
import { Public } from '~/platform/access/public.decorator.js';

@Public()
@Resolver()
export class AuthResolver {
  constructor(private readonly auth: AuthService) {}

  @Mutation(() => AuthPayload)
  signUp(@Args('input') input: SignUpInput): Promise<AuthPayload> {
    return this.auth.signUp(input);
  }

  @Mutation(() => AuthPayload)
  login(@Args('input') input: LoginInput): Promise<AuthPayload> {
    return this.auth.login(input);
  }
}
