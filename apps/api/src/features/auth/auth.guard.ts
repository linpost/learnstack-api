import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { Types } from 'mongoose';
import { IS_PUBLIC_KEY } from '~/platform/access/public.decorator.js';
import { TenantContext } from '~/platform/tenancy/tenant-context.js';
import type { Actor } from './actor.js';
import { jwtClaimsSchema } from './jwt-claims.js';
import { requestFrom } from './request-from.js';

const BEARER = /^Bearer (\S+)$/;

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.isPublic(context)) return true;
    const request = requestFrom(context);
    const actor = await this.actorFrom(request);
    request.actor = actor;
    TenantContext.bindRequestScope({ kind: 'tenant', orgId: actor.orgId });
    return true;
  }

  private isPublic(context: ExecutionContext): boolean {
    return (
      this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? false
    );
  }

  private async actorFrom(request: Request): Promise<Actor> {
    const token = BEARER.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Missing bearer token');
    const claims = jwtClaimsSchema.safeParse(await this.verify(token));
    if (!claims.success) throw new UnauthorizedException('Invalid token');
    return {
      userId: new Types.ObjectId(claims.data.sub),
      orgId: new Types.ObjectId(claims.data.orgId),
      role: claims.data.role,
    };
  }

  private async verify(token: string): Promise<object> {
    try {
      return await this.jwt.verifyAsync<object>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
