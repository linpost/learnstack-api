import {
  Controller,
  Logger,
  Param,
  Query,
  Sse,
  SseSignal,
  UseGuards,
  type MessageEvent,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import type { Types } from 'mongoose';
import type { Actor } from '~/features/auth/actor.js';
import { CurrentUser } from '~/features/auth/current-user.decorator.js';
import { ParseObjectIdPipe } from '~/platform/validation/parse-object-id.pipe.js';
import { AskTutorQuery } from './ask-tutor.query.js';
import { toMessageEvents } from './tutor-events.js';
import { TutorService } from './tutor.service.js';
import { TutorThrottlerGuard } from './tutor-throttler.guard.js';

@Controller('lessons')
@UseGuards(TutorThrottlerGuard)
export class TutorController {
  private readonly logger = new Logger(TutorController.name);

  constructor(private readonly tutor: TutorService) {}

  @Sse(':id/tutor')
  async ask(
    @Param('id', ParseObjectIdPipe) lessonId: Types.ObjectId,
    @Query() { q }: AskTutorQuery,
    @CurrentUser() actor: Actor,
    @SseSignal() signal: AbortSignal,
  ): Promise<Observable<MessageEvent>> {
    const conversation = await this.tutor.start(lessonId, q, actor);
    return toMessageEvents(
      this.tutor.answer(conversation, signal),
      this.logger,
    );
  }
}
