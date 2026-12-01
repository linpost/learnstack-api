import { Field, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class LessonProgress {
  @Field()
  completed!: boolean;
}
