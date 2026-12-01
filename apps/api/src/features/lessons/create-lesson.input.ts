import { Field, ID, InputType, Int } from '@nestjs/graphql';
import { IsInt, IsMongoId, IsString, Length, Max, Min } from 'class-validator';

@InputType()
export class CreateLessonInput {
  @Field(() => ID)
  @IsMongoId()
  courseId!: string;

  @Field()
  @Length(3, 120)
  title!: string;

  @Field()
  @IsString()
  @Length(1, 50_000)
  body!: string;

  @Field(() => Int)
  @IsInt()
  @Min(1)
  @Max(600)
  estimatedMinutes!: number;
}
