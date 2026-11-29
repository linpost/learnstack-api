import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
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
});
