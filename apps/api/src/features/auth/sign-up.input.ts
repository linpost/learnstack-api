import { Field, InputType } from '@nestjs/graphql';
import { IsEmail, IsString, Length, Matches } from 'class-validator';
import { ORG_SLUG_PATTERN } from '~/features/organizations/organization.schema.js';

@InputType()
export class SignUpInput {
  @Field()
  @IsString()
  @Length(2, 80)
  orgName!: string;

  @Field()
  @Length(2, 40)
  @Matches(ORG_SLUG_PATTERN)
  orgSlug!: string;

  @Field()
  @IsString()
  @Length(2, 80)
  name!: string;

  @Field()
  @IsEmail()
  email!: string;

  @Field()
  @IsString()
  @Length(12, 128)
  password!: string;
}
