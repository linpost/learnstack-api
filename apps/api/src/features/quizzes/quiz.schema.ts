import { Field, ID, Int, ObjectType } from '@nestjs/graphql';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@ObjectType('QuizQuestion')
@Schema({ _id: false })
export class QuizQuestion {
  @Field()
  @Prop({ required: true })
  prompt!: string;

  @Field(() => [String])
  @Prop({ type: [String], required: true })
  options!: string[];

  @Field(() => Int)
  @Prop({ required: true })
  answerIndex!: number;

  @Field()
  @Prop({ required: true })
  explanation!: string;
}

@Schema({ _id: false })
export class QuizUsage {
  @Prop({ required: true })
  inputTokens!: number;

  @Prop({ required: true })
  outputTokens!: number;
}

@ObjectType('Quiz')
@Schema({ collection: 'quizzes' })
export class Quiz {
  @Field(() => ID, { name: 'id' })
  _id!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  orgId!: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'Lesson',
    required: true,
    immutable: true,
  })
  lessonId!: Types.ObjectId;

  @Field(() => [QuizQuestion])
  @Prop({ type: [SchemaFactory.createForClass(QuizQuestion)], required: true })
  questions!: QuizQuestion[];

  @Field(() => Int)
  @Prop({ required: true })
  lessonVersion!: number;

  @Field()
  @Prop({ required: true })
  promptVersion!: string;

  @Prop({ required: true })
  provider!: string;

  @Field()
  @Prop({ required: true })
  model!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  generatedBy!: Types.ObjectId;

  @Field()
  @Prop({ required: true })
  generatedAt!: Date;

  @Prop({ type: SchemaFactory.createForClass(QuizUsage), required: true })
  usage!: QuizUsage;
}

export const QuizSchema = SchemaFactory.createForClass(Quiz);
QuizSchema.index({ orgId: 1, lessonId: 1 }, { unique: true });

export type GeneratedQuiz = Omit<Quiz, '_id' | 'orgId' | 'lessonId'>;
