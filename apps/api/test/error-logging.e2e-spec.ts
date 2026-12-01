import { Logger, type INestApplication } from '@nestjs/common';
import { Types } from 'mongoose';
import type { App } from 'supertest/types.js';
import type { MockInstance } from 'vitest';
import { CoursesService } from '~/features/courses/courses.service.js';
import { createTestApp } from './support/create-test-app.js';
import { gqlAs } from './support/gql.js';
import { createTenant, type TestTenant } from './support/tenant.fixture.js';

const COURSE = `
  query Course($id: ID!) {
    course(id: $id) { id }
  }
`;

const COURSES = `
  query Courses {
    courses { edges { node { id } } }
  }
`;

describe('error logging', () => {
  let app: INestApplication<App>;
  let tenant: TestTenant;
  let errorLog: MockInstance<Logger['error']>;
  let infoLog: MockInstance<Logger['log']>;

  beforeAll(async () => {
    app = await createTestApp();
    tenant = await createTenant(app);
  });

  beforeEach(() => {
    errorLog = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    infoLog = vi.spyOn(Logger.prototype, 'log');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  function operationLogs(): unknown[] {
    return infoLog.mock.calls
      .filter(([, message]) => message === 'graphql operation')
      .map(([fields]): unknown => fields);
  }

  it('does not log a domain error as an error', async () => {
    const res = await gqlAs(app, tenant.learner.token, COURSE, {
      id: new Types.ObjectId().toHexString(),
    }).expect(200);

    expect(res.body.errors[0].extensions.code).toBe('NOT_FOUND');
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('records the error code on the operation log line', async () => {
    await gqlAs(app, tenant.learner.token, COURSE, {
      id: new Types.ObjectId().toHexString(),
    }).expect(200);

    expect(operationLogs()).toEqual([
      expect.objectContaining({
        operationName: 'Course',
        errorCodes: ['NOT_FOUND'],
      }),
    ]);
  });

  it('still logs an unexpected error, without leaking it to the client', async () => {
    vi.spyOn(app.get(CoursesService), 'list').mockRejectedValue(
      new Error('database exploded'),
    );

    const res = await gqlAs(app, tenant.learner.token, COURSES).expect(200);

    expect(res.body.errors).toEqual([
      expect.objectContaining({
        message: 'Internal server error',
        extensions: { code: 'INTERNAL_SERVER_ERROR' },
      }),
    ]);
    expect(errorLog).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'database exploded' }),
    );
  });
});
