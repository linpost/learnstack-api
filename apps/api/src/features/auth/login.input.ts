import { Field, InputType } from '@nestjs/graphql';
import { IsEmail, IsString, Length } from 'class-validator';

@InputType()
export class LoginInput {
  @Field()
  @IsString()
  orgSlug!: string;

  @Field()
  @IsEmail()
  email!: string;

  @Field()
  @IsString()
  @Length(1, 128)
  password!: string;
}
