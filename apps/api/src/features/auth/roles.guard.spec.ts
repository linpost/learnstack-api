import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Types } from 'mongoose';
import { Role } from '~/features/users/role.js';
import type { Actor } from './actor.js';
import { Roles } from './roles.decorator.js';
import { RolesGuard } from './roles.guard.js';

class OpenResolver {
  anyone(): void {}

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  staffOnly(): void {}
}

@Roles(Role.ADMIN)
class AdminResolver {
  inheritsClassRoles(): void {}

  @Roles(Role.LEARNER)
  overridesClassRoles(): void {}
}

function actorWith(role: Role): Actor {
  return {
    userId: new Types.ObjectId(),
    orgId: new Types.ObjectId(),
    role,
  };
}

function contextFor(
  resolver: object,
  handler: () => void,
  actor?: Actor,
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => resolver,
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => ({ actor }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it('allows any request when no roles are required', () => {
    const context = contextFor(OpenResolver, OpenResolver.prototype.anyone);
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows an actor whose role is listed', () => {
    const context = contextFor(
      OpenResolver,
      OpenResolver.prototype.staffOnly,
      actorWith(Role.INSTRUCTOR),
    );
    expect(guard.canActivate(context)).toBe(true);
  });

  it('rejects an actor whose role is not listed', () => {
    const context = contextFor(
      OpenResolver,
      OpenResolver.prototype.staffOnly,
      actorWith(Role.LEARNER),
    );
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('rejects a request without an actor when roles are required', () => {
    const context = contextFor(OpenResolver, OpenResolver.prototype.staffOnly);
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('applies class-level roles to undecorated methods', () => {
    const handler = AdminResolver.prototype.inheritsClassRoles;
    expect(
      guard.canActivate(
        contextFor(AdminResolver, handler, actorWith(Role.ADMIN)),
      ),
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        contextFor(AdminResolver, handler, actorWith(Role.INSTRUCTOR)),
      ),
    ).toThrow(ForbiddenException);
  });

  it('lets method-level roles override class-level roles', () => {
    const handler = AdminResolver.prototype.overridesClassRoles;
    expect(
      guard.canActivate(
        contextFor(AdminResolver, handler, actorWith(Role.LEARNER)),
      ),
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        contextFor(AdminResolver, handler, actorWith(Role.ADMIN)),
      ),
    ).toThrow(ForbiddenException);
  });
});
