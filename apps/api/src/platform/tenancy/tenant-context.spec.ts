import { Types } from 'mongoose';
import { setTimeout as sleep } from 'node:timers/promises';
import { MissingTenantContextError, TenantContext } from './tenant-context.js';

describe('TenantContext', () => {
  const orgId = new Types.ObjectId();
  const otherOrgId = new Types.ObjectId();

  it('has no scope outside any context, and refuses scoped access', () => {
    expect(TenantContext.current()).toBeUndefined();
    expect(() => TenantContext.scopedOrgId()).toThrow(
      MissingTenantContextError,
    );
  });

  it('scopes to the org inside run', () => {
    const scoped = TenantContext.run({ kind: 'tenant', orgId }, () =>
      TenantContext.scopedOrgId(),
    );

    expect(scoped).toEqual(orgId);
  });

  it('gives a system scope no org filter', () => {
    const scoped = TenantContext.runAsSystem('seed', () =>
      TenantContext.scopedOrgId(),
    );

    expect(scoped).toBeUndefined();
  });

  it('refuses scoped access in a request that is not bound yet', () => {
    TenantContext.openRequestScope(() => {
      expect(() => TenantContext.scopedOrgId()).toThrow(
        MissingTenantContextError,
      );
    });
  });

  it('makes a binding done in a nested async step visible to the rest of the request', async () => {
    const seen = await TenantContext.openRequestScope(async () => {
      await (async () => {
        await sleep(1);
        TenantContext.bindRequestScope({ kind: 'tenant', orgId });
      })();
      await sleep(1);
      return TenantContext.scopedOrgId();
    });

    expect(seen).toEqual(orgId);
  });

  it('accepts binding the same tenant twice', () => {
    TenantContext.openRequestScope(() => {
      TenantContext.bindRequestScope({ kind: 'tenant', orgId });
      TenantContext.bindRequestScope({
        kind: 'tenant',
        orgId: new Types.ObjectId(orgId.toHexString()),
      });

      expect(TenantContext.scopedOrgId()).toEqual(orgId);
    });
  });

  it('refuses to rebind a request to another tenant', () => {
    TenantContext.openRequestScope(() => {
      TenantContext.bindRequestScope({ kind: 'tenant', orgId });

      expect(() =>
        TenantContext.bindRequestScope({ kind: 'tenant', orgId: otherOrgId }),
      ).toThrow('already bound to another tenant');
      expect(TenantContext.scopedOrgId()).toEqual(orgId);
    });
  });

  it('refuses to bind outside a request', () => {
    expect(() =>
      TenantContext.bindRequestScope({ kind: 'tenant', orgId }),
    ).toThrow('No request is open');
  });

  it('keeps concurrent requests apart', async () => {
    const request = (
      org: Types.ObjectId,
      delay: number,
    ): Promise<Types.ObjectId | undefined> =>
      TenantContext.openRequestScope(async () => {
        TenantContext.bindRequestScope({ kind: 'tenant', orgId: org });
        await sleep(delay);
        return TenantContext.scopedOrgId();
      });

    const [first, second] = await Promise.all([
      request(orgId, 5),
      request(otherOrgId, 1),
    ]);

    expect(first).toEqual(orgId);
    expect(second).toEqual(otherOrgId);
  });
});
