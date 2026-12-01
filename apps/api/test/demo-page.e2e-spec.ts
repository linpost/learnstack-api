import type { INestApplication } from '@nestjs/common';
import { Script } from 'node:vm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from './support/create-test-app.js';

describe('demo page', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(['/', '/demo.html'])(
    'serves the page at %s without a token',
    async path => {
      const res = await request(app.getHttpServer()).get(path).expect(200);

      expect(res.headers['content-type']).toMatch(/^text\/html/);
      expect(res.text).toContain('<title>learnstack · AI tutor demo</title>');
    },
  );

  it('ships a script that parses', async () => {
    const res = await request(app.getHttpServer()).get('/demo.html');
    const script = /<script>([\s\S]*)<\/script>/.exec(res.text)?.[1];

    expect(script).toBeDefined();
    expect(() => new Script(script ?? '')).not.toThrow();
  });

  it('leaves the API routes alone', async () => {
    await request(app.getHttpServer()).get('/health/live').expect(200);
    await request(app.getHttpServer())
      .get('/lessons/000000000000000000000000/tutor?q=hi')
      .expect(401);
  });
});
