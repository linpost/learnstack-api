import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { inject } from 'vitest';
import { configureMongoose } from '~/platform/database/configure-mongoose.js';
import { OrganizationsModule } from './organizations.module.js';
import { OrganizationsRepository } from './organizations.repository.js';
import { Organization } from './organization.schema.js';
import type { Model } from 'mongoose';

configureMongoose();

describe('UsersRepository', () => {
  let moduleRef: TestingModule;
  let organizations: OrganizationsRepository;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(inject('mongoUri'), {
          dbName: 'organizations_repository_spec',
        }),
        OrganizationsModule,
      ],
    }).compile();
    const model = moduleRef.get<Model<Organization>>(
      getModelToken(Organization.name),
    );
    await model.db.dropDatabase();
    await model.syncIndexes();
    organizations = moduleRef.get(OrganizationsRepository);
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('normalises the slug and finds it without a tenant context', async () => {
    await organizations.create({ name: 'Acme', slug: ' ACME ' });
    expect((await organizations.findBySlug('acme'))?.name).toBe('Acme');
  });

  it('rejects a duplicate slug', async () => {
    await expect(
      organizations.create({ name: 'Acme 2', slug: 'acme' }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('rejects a malformed slug', async () => {
    await expect(
      organizations.create({ name: 'Bad', slug: 'not a slug!' }),
    ).rejects.toThrow(/slug/);
  });
});
