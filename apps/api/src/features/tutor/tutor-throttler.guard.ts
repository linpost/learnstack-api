import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

@Injectable()
export class TutorThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Request): Promise<string> {
    if (!req.actor) throw new UnauthorizedException();
    return Promise.resolve(req.actor.userId.toHexString());
  }

  protected override throwThrottlingException(): Promise<void> {
    throw new HttpException(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: 'RATE_LIMITED',
        message: 'Too many tutor questions, try again in a minute',
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
