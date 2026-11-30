import mongoose from 'mongoose';
import { tenantScopePlugin } from '~/platform/tenancy/tenant-scope.plugin.js';

let configured = false;

export function configureMongoose(): void {
  if (configured) return;
  configured = true;
  mongoose.set('transactionAsyncLocalStorage', true);
  mongoose.plugin(tenantScopePlugin);
}
