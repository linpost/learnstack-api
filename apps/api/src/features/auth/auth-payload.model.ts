import { Field, ObjectType } from '@nestjs/graphql';
import { User, type UserRecord } from '~/features/users/user.schema.js';
import { Organization } from '~/features/organizations/organization.schema.js';

@ObjectType()
export class AuthPayload {
  @Field()
  accessToken!: string;

  @Field(() => User)
  user!: UserRecord;

  @Field(() => Organization)
  organization!: Organization;
}
