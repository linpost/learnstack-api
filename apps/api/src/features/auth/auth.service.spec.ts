import { MongooseModule } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { inject } from 'vitest';
import { OrganizationsRepository } from '~/features/organizations/organizations.repository.js';
import { UsersRepository } from '~/features/users/users.repository.js';
import { AppConfigModule } from '~/platform/config/app-config.module.js';
import { configureMongoose } from '~/platform/database/configure-mongoose.js';
import { AuthModule } from './auth.module.js';
import { AuthService } from './auth.service.js';

configureMongoose();

describe('AuthService.signUp', () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        AppConfigModule,
        MongooseModule.forRoot(inject('mongoUri'), {
          dbName: 'auth_service_spec',
        }),
        AuthModule,
      ],
    })
      .overrideProvider(UsersRepository)
      .useValue({
        create: () => Promise.reject(new Error('user insert failed')),
      })
      .compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('rolls back the organization when creating its admin fails', async () => {
    const auth = moduleRef.get(AuthService);
    const organizations = moduleRef.get(OrganizationsRepository);

    await expect(
      auth.signUp({
        orgName: 'Acme',
        orgSlug: 'rollback-check',
        name: 'Ada',
        email: 'ada@acme.dev',
        password: 'correct horse battery staple',
      }),
    ).rejects.toThrow('user insert failed');

    expect(await organizations.findBySlug('rollback-check')).toBeNull();
  });
});
