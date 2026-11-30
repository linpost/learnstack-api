import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '~/features/users/role.js';
import { ROLES_KEY } from './roles.decorator.js';
import { requestFrom } from './request-from.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required?.length) return true;
    const actor = requestFrom(context).actor;
    if (!actor || !required.includes(actor.role)) {
      throw new ForbiddenException('Insufficient role');
    }
    return true;
  }
}
