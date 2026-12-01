import type { Params } from 'nestjs-pino';
import type { AppConfig } from '~/platform/config/app-config.js';
import { requestIdFrom } from './request-id.js';

interface SerializedRequest {
  url?: string;
  query?: unknown;
}

export function loggerParams(config: AppConfig): Params {
  const isDevelopment = config.get('NODE_ENV') === 'development';
  return {
    pinoHttp: {
      serializers: { req: withoutQueryString },
      level: config.get('LOG_LEVEL'),
      genReqId: requestIdFrom,
      quietReqLogger: true,
      redact: ['req.headers.authorization', 'req.headers.cookie'],
      autoLogging: { ignore: req => req.url?.startsWith('/health') ?? false },
      transport: isDevelopment
        ? { target: 'pino-pretty', options: { singleLine: true } }
        : undefined,
    },
  };
}

export function withoutQueryString<T extends SerializedRequest>(
  req: T,
): Omit<T, 'query'> {
  const { query: _query, ...rest } = req;
  return { ...rest, url: rest.url?.split('?')[0] };
}
