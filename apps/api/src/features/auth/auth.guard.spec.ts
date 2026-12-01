import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { Types } from 'mongoose';
import { Role } from '~/features/users/role.js';
import { Public } from '~/platform/access/public.decorator.js';
import {
  TenantContext,
  type TenantScope,
} from '~/platform/tenancy/tenant-context.js';
import { AuthGuard } from './auth.guard.js';

const SECRET = 'auth-guard-spec-secret';

class Handlers {
  protected(): void {}

  @Public()
  open(): void {}
}

const handlers = new Handlers();

function contextFor(
  handler: () => void,
  request: Partial<Request>,
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => Handlers,
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function requestWith(authorization?: string): Partial<Request> {
  return { headers: authorization === undefined ? {} : { authorization } };
}

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('AuthGuard', () => {
  const jwt = new JwtService({
    secret: SECRET,
    signOptions: { algorithm: 'HS256', expiresIn: 60 },
    verifyOptions: { algorithms: ['HS256'] },
  });
  const forge = new JwtService({ secret: SECRET });
  const guard = new AuthGuard(new Reflector(), jwt);
  const claims = {
    sub: new Types.ObjectId().toHexString(),
    orgId: new Types.ObjectId().toHexString(),
    role: Role.INSTRUCTOR,
  };

  async function activate(
    handler: () => void,
    request: Partial<Request>,
  ): Promise<TenantScope | undefined> {
    return TenantContext.openRequestScope(async () => {
      await guard.canActivate(contextFor(handler, request));
      return TenantContext.current();
    });
  }

  async function expectRejected(authorization?: string): Promise<void> {
    await expect(
      activate(handlers.protected, requestWith(authorization)),
    ).rejects.toThrow(UnauthorizedException);
  }

  it('lets a public handler through without a token or a tenant', async () => {
    const request = requestWith();

    const scope = await activate(handlers.open, request);

    expect(scope).toBeUndefined();
    expect(request.actor).toBeUndefined();
  });

  it('sets the actor and binds the tenant from a valid token', async () => {
    const request = requestWith(`Bearer ${await jwt.signAsync(claims)}`);

    const scope = await activate(handlers.protected, request);

    expect(request.actor).toEqual({
      userId: new Types.ObjectId(claims.sub),
      orgId: new Types.ObjectId(claims.orgId),
      role: Role.INSTRUCTOR,
    });
    expect(scope).toEqual({
      kind: 'tenant',
      orgId: new Types.ObjectId(claims.orgId),
    });
  });

  it.each([
    ['no Authorization header', undefined],
    ['an empty header', ''],
    ['a non-bearer scheme', 'Basic dXNlcjpwYXNz'],
    ['a bearer without a token', 'Bearer '],
    ['a token with trailing data', 'Bearer a.b.c extra'],
    ['a malformed token', 'Bearer not-a-jwt'],
  ])('rejects %s', async (_label, authorization) => {
    await expectRejected(authorization);
  });

  it('rejects a token signed with another secret', async () => {
    const token = await forge.signAsync(claims, { secret: 'another-secret' });

    await expectRejected(`Bearer ${token}`);
  });

  it('rejects an expired token', async () => {
    const expired = Math.floor(Date.now() / 1000) - 60;
    const token = await forge.signAsync({ ...claims, exp: expired });

    await expectRejected(`Bearer ${token}`);
  });

  it('rejects a token signed with another algorithm, even with the right secret', async () => {
    const token = await forge.signAsync(claims, { algorithm: 'HS512' });

    await expectRejected(`Bearer ${token}`);
  });

  it('rejects an unsigned token', async () => {
    const token = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url(claims)}.`;

    await expectRejected(`Bearer ${token}`);
  });

  it.each([
    ['an unknown role', { ...claims, role: 'SUPERUSER' }],
    ['an orgId that is not an ObjectId', { ...claims, orgId: 'acme' }],
    ['no subject', { orgId: claims.orgId, role: claims.role }],
    ['no orgId', { sub: claims.sub, role: claims.role }],
  ])('rejects a valid signature over %s', async (_label, payload) => {
    const token = await jwt.signAsync(payload);

    await expectRejected(`Bearer ${token}`);
  });
});
