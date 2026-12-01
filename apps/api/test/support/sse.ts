import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';

export interface SseEvent {
  id?: string;
  event: string;
  data: unknown;
}

export interface SseResponse {
  status: number;
  contentType: string | undefined;
  events: SseEvent[];
  body: unknown;
  headers: Record<string, string | undefined>;
}

export async function getSse(
  app: INestApplication<App>,
  path: string,
  token?: string,
): Promise<SseResponse> {
  const req = request(app.getHttpServer())
    .get(path)
    .buffer(true)
    .parse((res, done) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (text += chunk));
      res.on('end', () => done(null, text));
    });
  if (token) void req.set('authorization', `Bearer ${token}`);
  const res = await req;
  const text = res.body as string;
  const contentType = res.headers['content-type'] as string | undefined;
  const isStream = contentType?.startsWith('text/event-stream') ?? false;
  return {
    status: res.status,
    contentType,
    events: isStream ? parseEvents(text) : [],
    body: isStream ? undefined : (JSON.parse(text) as unknown),
    headers: res.headers as Record<string, string | undefined>,
  };
}

function parseEvents(text: string): SseEvent[] {
  return text
    .split('\n\n')
    .filter(block => block.trim() && !block.startsWith(':'))
    .map(block => {
      const fields = new Map<string, string>();
      for (const line of block.split('\n')) {
        const separator = line.indexOf(':');
        fields.set(line.slice(0, separator), line.slice(separator + 1).trim());
      }
      return {
        id: fields.get('id'),
        event: fields.get('event') ?? 'message',
        data: JSON.parse(fields.get('data') ?? 'null') as unknown,
      };
    });
}
