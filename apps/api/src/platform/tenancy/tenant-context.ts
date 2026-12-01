import type { Types } from 'mongoose';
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

function isSameScope(a: TenantScope, b: TenantScope): boolean {
  return a.kind === 'tenant' && b.kind === 'tenant' && a.orgId.equals(b.orgId);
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

  openRequestScope<T>(fn: () => T): T {
    return storage.run({}, fn);
  },

  bindRequestScope(scope: TenantScope): void {
    const holder = storage.getStore();
    if (!holder) throw new Error('No request is open');
    if (holder.scope && !isSameScope(holder.scope, scope)) {
      throw new Error('Request scope is already bound to another tenant');
    }
    holder.scope = scope;
  },
};
