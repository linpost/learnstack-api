import type { NextFunction, Request, Response } from 'express';
import { TenantContext } from './tenant-context.js';

export function tenantScopeMiddleware(
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  TenantContext.openRequestScope(next);
}
