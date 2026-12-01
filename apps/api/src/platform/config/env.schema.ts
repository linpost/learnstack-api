import z from 'zod';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\//)
    .default('mongodb://localhost:27017/learnstack?directConnection=true'),
  JWT_SECRET: z.string().min(32),
  JWT_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  LLM_PROVIDER: z.enum(['mock']).default('mock'),
  LLM_MOCK_TOKEN_DELAY_MS: z.coerce.number().int().min(0).default(0),
});

export type Env = z.infer<typeof envSchema>;
