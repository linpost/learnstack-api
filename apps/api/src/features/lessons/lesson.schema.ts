import { Field, ID, Int, ObjectType } from '@nestjs/graphql';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@ObjectType('Lesson')
@Schema({ collection: 'lessons', timestamps: true })
export class Lesson {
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

  @Field()
  @Prop({ required: true, trim: true, maxlength: 120 })
  title!: string;

  @Field()
  @Prop({ required: true, maxlength: 50_000 })
  body!: string;

  @Field(() => Int)
  @Prop({ required: true, min: 1, max: 600 })
  estimatedMinutes!: number;

  @Field(() => Int)
  @Prop({ required: true, default: 1 })
  version!: number;

  @Field()
  createdAt!: Date;

  @Field()
  updatedAt!: Date;
}

export const LessonSchema = SchemaFactory.createForClass(Lesson);
LessonSchema.index({ orgId: 1, courseId: 1 });

export type NewLesson = Pick<
  Lesson,
  'courseId' | 'title' | 'body' | 'estimatedMinutes'
>;
export type LessonChanges = Partial<
  Pick<Lesson, 'title' | 'body' | 'estimatedMinutes'>
>;
