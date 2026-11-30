import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { Types, type Model } from 'mongoose';
import { inject } from 'vitest';
import { configureMongoose } from '~/platform/database/configure-mongoose.js';
import { TenantContext } from '~/platform/tenancy/tenant-context.js';
import { Role } from './role.js';
import { User } from './user.schema.js';
import { UsersModule } from './users.module.js';
import { UsersRepository } from './users.repository.js';

configureMongoose();

describe('UsersRepository', () => {
  const orgA = new Types.ObjectId();
  const orgB = new Types.ObjectId();
  const ada = {
    email: ' Ada@Example.com ',
    name: 'Ada',
    role: Role.ADMIN,
    passwordHash: 'hash',
  };
  const inOrg = <T>(orgId: Types.ObjectId, fn: () => Promise<T>): Promise<T> =>
    TenantContext.run({ kind: 'tenant', orgId }, fn);

  let moduleRef: TestingModule;
  let users: UsersRepository;
  let adaId: Types.ObjectId;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(inject('mongoUri'), {
          dbName: 'users_repository_spec',
        }),
        UsersModule,
      ],
    }).compile();
    const model = moduleRef.get<Model<User>>(getModelToken(User.name));
    await model.db.dropDatabase();
    await model.syncIndexes();
    users = moduleRef.get(UsersRepository);
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('stamps orgId from the tenant context and never returns the hash', async () => {
    const created = await inOrg(orgA, () => users.create(ada));
    adaId = created._id;
    expect(created.orgId.equals(orgA)).toBe(true);
    expect(created.email).toBe('ada@example.com');
    expect(created).not.toHaveProperty('passwordHash');
  });

  it('finds credentials by email regardless of case and spacing', async () => {
    const credentials = await inOrg(orgA, () =>
      users.findCredentialsByEmail('  ADA@example.COM'),
    );
    expect(credentials?.passwordHash).toBe('hash');
  });

  it('does not return the hash from findById', async () => {
    const found = await inOrg(orgA, () => users.findById(adaId));
    expect(found).not.toHaveProperty('passwordHash');
  });

  it('rejects a duplicate email within an org', async () => {
    await expect(inOrg(orgA, () => users.create(ada))).rejects.toMatchObject({
      code: 11000,
    });
  });

  it('allows the same email in another org', async () => {
    await expect(inOrg(orgB, () => users.create(ada))).resolves.toMatchObject({
      email: 'ada@example.com',
    });
  });

  it('hides users of another org', async () => {
    expect(await inOrg(orgB, () => users.findById(adaId))).toBeNull();
  });
});
