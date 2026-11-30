import { Types } from 'mongoose';
import { AsyncLocalStorage } from 'node:async_hooks';

export type TenantScope =
  | { kind: 'tenant'; orgId: Types.ObjectId }
  | { kind: 'system'; reason: string };

interface ScopeHolder {
  scope?: TenantScope;
}

const storage = new AsyncLocalStorage<ScopeHolder>();

export class MissingTenantContextError extends Error {
  constructor() {
    super('Tenant-scoped data access outside a tenant context');
  }
}

export const TenantContext = {
  run<T>(scope: TenantScope, fn: () => T): T {
    return storage.run({ scope }, fn);
  },

  runAsSystem<T>(reason: string, fn: () => T): T {
    return storage.run({ scope: { kind: 'system', reason } }, fn);
  },

  current(): TenantScope | undefined {
    return storage.getStore()?.scope;
  },

  scopedOrgId(): Types.ObjectId | undefined {
    const scope = storage.getStore()?.scope;
    if (!scope) throw new MissingTenantContextError();
    return scope.kind == 'tenant' ? scope.orgId : undefined;
  },
};
