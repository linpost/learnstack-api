import type { NextFunction, Request, Response } from 'express';
import { QueryCounter } from './query-counter.js';

export function queryCountMiddleware(
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  QueryCounter.track(next);
}
