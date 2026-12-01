import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

// Without minimize: false, Mongoose drops empty tool arguments ({}) on write.
@Schema({ _id: false, minimize: false })
export class TutorToolCallSummary {
  @Prop({ required: true })
  name!: string;

  @Prop({ type: MongooseSchema.Types.Mixed })
  arguments!: unknown;

  @Prop({ required: true })
  ok!: boolean;

  @Prop()
  error?: string;
}

@Schema({ _id: false })
export class TutorMessage {
  @Prop({ required: true, enum: ['user', 'assistant'] })
  role!: 'user' | 'assistant';

  @Prop({ required: true, default: '' })
  content!: string;

  @Prop({ type: [SchemaFactory.createForClass(TutorToolCallSummary)] })
  toolCalls?: TutorToolCallSummary[];

  @Prop({ required: true })
  at!: Date;
}

@Schema({ _id: false })
export class TokenTotals {
  @Prop({ required: true })
  inputTokens!: number;

  @Prop({ required: true })
  outputTokens!: number;
}

@Schema({ collection: 'tutorSessions', timestamps: true })
export class TutorSession {
  _id!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  orgId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, immutable: true })
  userId!: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'Lesson',
    required: true,
    immutable: true,
  })
  lessonId!: Types.ObjectId;

  @Prop({ type: [SchemaFactory.createForClass(TutorMessage)], default: [] })
  messages!: TutorMessage[];

  @Prop({ type: SchemaFactory.createForClass(TokenTotals) })
  tokenUsage!: TokenTotals;

  @Prop({ required: true })
  promptVersion!: string;

  @Prop({ required: true })
  provider!: string;

  @Prop({ required: true })
  model!: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const TutorSessionSchema = SchemaFactory.createForClass(TutorSession);
TutorSessionSchema.index(
  { orgId: 1, userId: 1, lessonId: 1 },
  { unique: true },
);
