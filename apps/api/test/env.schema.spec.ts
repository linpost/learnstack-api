import { envSchema } from '~/platform/config/env.schema.js';

describe('envSchema', () => {
  it('applies defaults when variables are missing', () => {
    expect(envSchema.parse({})).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      MONGODB_URI: 'mongodb://localhost:27017/learnstack?directConnection=true',
    });
  });

  it('coerces PORT from a string', () => {
    expect(envSchema.parse({ PORT: '8080' }).PORT).toBe(8080);
  });

  it.each([
    { PORT: 'abc' },
    { PORT: '-1' },
    { LOG_LEVEL: 'loud' },
    { MONGODB_URI: 'postgres://localhost/db' },
  ])('rejects %o', raw => {
    expect(envSchema.safeParse(raw).success).toBe(false);
  });

  it('accepts an Atlas SRV connection string', () => {
    const uri =
      'mongodb+srv://user:pass@cluster0.example.mongodb.net/learnstack';
    expect(envSchema.parse({ MONGODB_URI: uri }).MONGODB_URI).toBe(uri);
  });
});
