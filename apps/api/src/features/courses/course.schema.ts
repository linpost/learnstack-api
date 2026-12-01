import { Field, ID, ObjectType } from '@nestjs/graphql';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { CourseStatus } from './course-status.js';

@ObjectType('Course')
@Schema({ collection: 'courses', timestamps: true })
export class Course {
  @Field(() => ID, { name: 'id' })
  _id!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  orgId!: Types.ObjectId;

  @Field()
  @Prop({ required: true, trim: true, maxlength: 120 })
  title!: string;
  @Field()
  @Prop({ trim: true, maxlength: 2000, default: '' })
  description!: string;

  @Field(() => CourseStatus)
  @Prop({
    type: String,
    required: true,
    enum: Object.values(CourseStatus),
    default: CourseStatus.DRAFT,
  })
  status!: CourseStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, immutable: true })
  authorId!: Types.ObjectId;

  @Prop({ type: [Types.ObjectId], default: [] })
  lessonOrder!: Types.ObjectId[];

  @Field()
  createdAt!: Date;

  updatedAt!: Date;
}

export const CourseSchema = SchemaFactory.createForClass(Course);
CourseSchema.index({ orgId: 1, status: 1, createdAt: -1, _id: -1 });
CourseSchema.index({ orgId: 1, createdAt: -1, _id: -1 });

export type NewCourse = Pick<Course, 'title' | 'description' | 'authorId'>;
export type CourseChanges = Partial<Pick<Course, 'title' | 'description'>>;
