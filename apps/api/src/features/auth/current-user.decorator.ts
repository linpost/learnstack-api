import {
  createParamDecorator,
  type ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { Actor } from './actor.js';
import { requestFrom } from './request-from.js';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Actor => {
    const actor = requestFrom(context).actor;
    if (!actor) throw new UnauthorizedException();
    return actor;
  },
);
