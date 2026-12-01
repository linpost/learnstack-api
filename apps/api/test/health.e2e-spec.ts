import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from './support/create-test-app.js';

describe('health', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(['/health/live', '/health/ready'])('%s reports ok', async path => {
    const res = await request(app.getHttpServer()).get(path).expect(200);
    expect(res.body).toMatchObject({ status: 'ok' });
  });

  it('ready reports MongoDB as up', async () => {
    const res = await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200);
    expect(res.body).toMatchObject({ info: { mongodb: { status: 'up' } } });
  });

  it('live does not depend on MongoDB', async () => {
    const res = await request(app.getHttpServer())
      .get('/health/live')
      .expect(200);
    expect(res.body).toMatchObject({ info: {} });
    expect(res.body).not.toHaveProperty('info.mongodb');
  });
});
