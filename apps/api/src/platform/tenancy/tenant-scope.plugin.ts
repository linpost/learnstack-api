import type {
  Aggregate,
  MongooseQueryMiddleware,
  Query,
  Schema,
  Types,
} from 'mongoose';
import { TenantContext } from './tenant-context.js';

const SCOPED_QUERIES: MongooseQueryMiddleware[] = [
  'countDocuments',
  'deleteMany',
  'deleteOne',
  'distinct',
  'find',
  'findOne',
  'findOneAndDelete',
  'findOneAndReplace',
  'findOneAndUpdate',
  'replaceOne',
  'updateMany',
  'updateOne',
];

export function tenantScopePlugin(schema: Schema): void {
  if (schema.pathType('orgId') !== 'real') return;

  schema.pre(SCOPED_QUERIES, function (this: Query<unknown, unknown>) {
    const orgId = TenantContext.scopedOrgId();
    if (orgId) this.where({ orgId });
  });

  schema.pre('aggregate', function (this: Aggregate<unknown>) {
    const orgId = TenantContext.scopedOrgId();
    if (orgId) this.pipeline().unshift({ $match: { orgId } });
  });

  schema.pre('validate', function () {
    const orgId = TenantContext.scopedOrgId();
    if (orgId) this.set('orgId', orgId);
  });

  schema.pre('insertMany', function (docs: Array<{ orgId?: Types.ObjectId }>) {
    const orgId = TenantContext.scopedOrgId();
    if (orgId) for (const doc of docs) doc.orgId = orgId;
  });

  schema.pre('estimatedDocumentCount', function () {
    throw new Error('estimatedDocumentCount cannot be tenant-scoped');
  });

  schema.pre('bulkWrite', function () {
    throw new Error('bulkWrite bypasses tenant scoping');
  });
}
