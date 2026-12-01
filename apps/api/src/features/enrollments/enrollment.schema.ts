import { Field, ID, ObjectType } from '@nestjs/graphql';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@ObjectType('Enrollment')
@Schema({ collection: 'enrollments' })
export class Enrollment {
  @Field(() => ID, { name: 'id' })
  _id!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  orgId!: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'Course',
    required: true,
    immutable: true,
  })
  courseId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, immutable: true })
  userId!: Types.ObjectId;

  @Field()
  @Prop({ required: true })
  enrolledAt!: Date;

  @Field(() => [ID])
  @Prop({ type: [Types.ObjectId], default: [] })
  completedLessonIds!: Types.ObjectId[];

  @Field()
  @Prop({ required: true })
  lastActivityAt!: Date;
}

export const EnrollmentSchema = SchemaFactory.createForClass(Enrollment);
EnrollmentSchema.index({ orgId: 1, userId: 1, courseId: 1 }, { unique: true });
EnrollmentSchema.index({ orgId: 1, courseId: 1 });
EnrollmentSchema.index({ orgId: 1, userId: 1, enrolledAt: -1, _id: -1 });
