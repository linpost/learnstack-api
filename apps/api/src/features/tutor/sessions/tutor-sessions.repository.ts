import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import type { TokenUsage } from '~/platform/llm/llm.types.js';
import {
  TutorSession,
  type TutorMessage,
  type TutorToolCallSummary,
} from './tutor-session.schema.js';

export const MAX_SESSION_MESSAGES = 40;

export interface SessionKey {
  userId: Types.ObjectId;
  lessonId: Types.ObjectId;
}

export interface Exchange {
  question: string;
  answer: string;
  toolCalls: TutorToolCallSummary[];
  usage: TokenUsage;
  promptVersion: string;
  provider: string;
  model: string;
}

@Injectable()
export class TutorSessionsRepository {
  constructor(
    @InjectModel(TutorSession.name)
    private readonly sessions: Model<TutorSession>,
  ) {}

  async recentMessages(
    { userId, lessonId }: SessionKey,
    limit: number,
  ): Promise<TutorMessage[]> {
    const session = await this.sessions
      .findOne({ userId, lessonId })
      .select({ messages: { $slice: -limit } })
      .lean()
      .exec();
    return session?.messages ?? [];
  }

  async recordExchange(
    { userId, lessonId }: SessionKey,
    exchange: Exchange,
  ): Promise<Types.ObjectId> {
    const at = new Date();
    const messages: TutorMessage[] = [
      { role: 'user', content: exchange.question, at },
      {
        role: 'assistant',
        content: exchange.answer,
        toolCalls: exchange.toolCalls,
        at,
      },
    ];
    const session = await this.sessions
      .findOneAndUpdate(
        { userId, lessonId },
        {
          $push: {
            messages: { $each: messages, $slice: -MAX_SESSION_MESSAGES },
          },
          $inc: {
            'tokenUsage.inputTokens': exchange.usage.inputTokens,
            'tokenUsage.outputTokens': exchange.usage.outputTokens,
          },
          $set: {
            promptVersion: exchange.promptVersion,
            provider: exchange.provider,
            model: exchange.model,
          },
        },
        { upsert: true, returnDocument: 'after', projection: { _id: 1 } },
      )
      .orFail()
      .lean()
      .exec();
    return session._id;
  }
}
