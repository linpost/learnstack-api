import { Field, ID, InputType } from '@nestjs/graphql';
import { ArrayMaxSize, ArrayUnique, IsMongoId } from 'class-validator';
import { MAX_LESSONS_PER_COURSE } from './course.limits.js';

@InputType()
export class ReorderLessonsInput {
  @Field(() => ID)
  @IsMongoId()
  courseId!: string;

  @Field(() => [ID])
  @IsMongoId({ each: true })
  @ArrayUnique()
  @ArrayMaxSize(MAX_LESSONS_PER_COURSE)
  lessonIds!: string[];
}
