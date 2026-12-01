import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class CourseStats {
  @Field(() => Int)
  enrolledCount!: number;

  @Field(() => Float, {
    description: 'Average fraction of lessons completed, from 0 to 1',
  })
  completionRate!: number;
}
