import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const TRUSTED_REQUEST_ID = /^[\w-]{1,128}$/;

export function requestIdFrom(
  req: IncomingMessage,
  res: ServerResponse,
): string {
  const incoming = req.headers['x-request-id'];
  const id =
    typeof incoming == 'string' && TRUSTED_REQUEST_ID.test(incoming)
      ? incoming
      : randomUUID();

  res.setHeader('x-request-id', id);
  return id;
}
