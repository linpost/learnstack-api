import { envSchema } from './env.schema.js';

const SECRET = 'x'.repeat(32);
function withSecret(raw: Record<string, unknown>): Record<string, unknown> {
  return { JWT_SECRET: SECRET, ...raw };
}

describe('envSchema', () => {
  it('applies defaults when variables are missing', () => {
    expect(envSchema.parse(withSecret({}))).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      MONGODB_URI: 'mongodb://localhost:27017/learnstack?directConnection=true',
      JWT_SECRET: SECRET,
      JWT_TTL_SECONDS: 3600,
      LLM_PROVIDER: 'mock',
      LLM_MOCK_TOKEN_DELAY_MS: 0,
      TUTOR_RATE_LIMIT_PER_MINUTE: 10,
    });
  });

  it.each([{}, { JWT_SECRET: 'too-short' }])(
    'rejects a missing or short JWT_SECRET: %o',
    raw => {
      expect(envSchema.safeParse(raw).success).toBe(false);
    },
  );

  it('coerces PORT from a string', () => {
    expect(
      envSchema.parse(
        withSecret({
          PORT: '8080',
        }),
      ).PORT,
    ).toBe(8080);
  });

  it.each([
    { PORT: 'abc' },
    { PORT: '-1' },
    { LOG_LEVEL: 'loud' },
    { MONGODB_URI: 'postgres://localhost/db' },
    { LLM_PROVIDER: 'openai' },
    { LLM_BASE_URL: 'ftp://llm.example.com' },
    { LLM_PROVIDER: 'openai-compatible' },
    { LLM_PROVIDER: 'openai-compatible', LLM_MODEL: 'some-model' },
    {
      LLM_PROVIDER: 'openai-compatible',
      LLM_BASE_URL: 'https://llm.example.com/v1',
    },
    {
      TUTOR_RATE_LIMIT_PER_MINUTE: '0',
    },
  ])('rejects %o', raw => {
    expect(envSchema.safeParse(withSecret(raw)).success).toBe(false);
  });

  it('accepts an Atlas SRV connection string', () => {
    const uri =
      'mongodb+srv://user:pass@cluster0.example.mongodb.net/learnstack';
    expect(envSchema.parse(withSecret({ MONGODB_URI: uri })).MONGODB_URI).toBe(
      uri,
    );
  });

  it('accepts ollama with no other LLM settings', () => {
    expect(
      envSchema.parse(withSecret({ LLM_PROVIDER: 'ollama' })).LLM_PROVIDER,
    ).toBe('ollama');
  });

  it('accepts openai-compatible with a base URL and a model', () => {
    const env = envSchema.parse(
      withSecret({
        LLM_PROVIDER: 'openai-compatible',
        LLM_BASE_URL:
          'https://generativelanguage.googleapis.com/v1beta/openai/',
        LLM_MODEL: 'some-model',
        LLM_API_KEY: 'key',
      }),
    );

    expect(env).toMatchObject({
      LLM_PROVIDER: 'openai-compatible',
      LLM_MODEL: 'some-model',
    });
  });
});
