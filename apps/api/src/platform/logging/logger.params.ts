import type { Params } from 'nestjs-pino';
import { AppConfig } from '~/platform/config/app-config.js';
import { requestIdFrom } from './request-id.js';

export function loggerParams(config: AppConfig): Params {
  const isDevelopment = config.get('NODE_ENV') === 'development';
  return {
    pinoHttp: {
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
