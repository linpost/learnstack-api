import mongoose, { Schema, Types, type Connection, type Model } from 'mongoose';
import { inject } from 'vitest';
import {
  MissingTenantContextError,
  TenantContext,
} from '~/platform/tenancy/tenant-context.js';
import { tenantScopePlugin } from '~/platform/tenancy/tenant-scope.plugin.js';

interface Course {
  orgId: Types.ObjectId;
  title: string;
}

describe('tenantScopePlugin', () => {
  const orgA = new Types.ObjectId();
  const orgB = new Types.ObjectId();
  let connection: Connection;
  let Courses: Model<Course>;
  let courseInA: Types.ObjectId;

  const inOrg = <T>(orgId: Types.ObjectId, fn: () => Promise<T>): Promise<T> =>
    TenantContext.run({ kind: 'tenant', orgId }, fn);

  beforeAll(async () => {
    connection = await mongoose
      .createConnection(inject('mongoUri'), {
        dbName: 'tenant_scope_plugin_spec',
      })
      .asPromise();
    await connection.dropDatabase();
    connection.plugin(tenantScopePlugin);
    Courses = connection.model<Course>(
      'Course',
      new Schema<Course>({
        orgId: { type: Schema.Types.ObjectId, required: true, immutable: true },
        title: { type: String, required: true },
      }),
    );
    courseInA = await inOrg(
      orgA,
      async () => (await Courses.create({ title: 'A1' }))._id,
    );
    await inOrg(orgB, async () => {
      await Courses.create({ title: 'B1', orgId: orgA });
    });
  });

  afterAll(async () => {
    await connection.close();
  });

  it('stamps orgId from the context and ignores a supplied one', async () => {
    const b1 = await TenantContext.runAsSystem('test', async () =>
      Courses.findOne({ title: 'B1' }).lean().exec(),
    );
    expect(b1?.orgId.equals(orgB)).toBe(true);
  });

  it('reads only the current org', async () => {
    const titles = await inOrg(orgA, async () =>
      (await Courses.find().lean().exec()).map(c => c.title),
    );
    expect(titles).toEqual(['A1']);
    expect(await inOrg(orgB, async () => Courses.countDocuments().exec())).toBe(
      1,
    );
  });

  it('scopes aggregation pipelines', async () => {
    const [group] = await inOrg(orgB, async () =>
      Courses.aggregate<{ n: number }>([
        { $group: { _id: null, n: { $sum: 1 } } },
      ]).exec(),
    );
    expect(group?.n).toBe(1);
  });

  it('hides another org’s document from findById', async () => {
    expect(
      await inOrg(orgB, async () => Courses.findById(courseInA).exec()),
    ).toBeNull();
  });

  it('cannot update or delete another org’s document', async () => {
    const update = await inOrg(orgB, async () =>
      Courses.updateOne({ _id: courseInA }, { title: 'hacked' }).exec(),
    );
    const deletion = await inOrg(orgB, async () =>
      Courses.deleteOne({ _id: courseInA }).exec(),
    );
    expect(update.matchedCount).toBe(0);
    expect(deletion.deletedCount).toBe(0);
  });

  it('cannot move a document to another org', async () => {
    await inOrg(orgA, async () =>
      Courses.updateOne({ _id: courseInA }, { orgId: orgB }).exec(),
    );
    const course = await inOrg(orgA, async () =>
      Courses.findById(courseInA).lean().exec(),
    );
    expect(course?.orgId.equals(orgA)).toBe(true);
  });

  it('throws when there is no tenant context', async () => {
    await expect(Courses.find().exec()).rejects.toThrow(
      MissingTenantContextError,
    );
  });

  it('disables operations that cannot be scoped', async () => {
    await expect(
      inOrg(orgA, async () => Courses.estimatedDocumentCount().exec()),
    ).rejects.toThrow('cannot be tenant-scoped');
  });

  it('lets an explicit system scope see every org', async () => {
    expect(
      await TenantContext.runAsSystem('test', async () =>
        Courses.countDocuments().exec(),
      ),
    ).toBe(2);
  });

  it('leaves collections without orgId alone', async () => {
    const Orgs = connection.model('Org', new Schema({ slug: String }));
    await expect(Orgs.create({ slug: 'acme' })).resolves.toBeDefined();
  });
});
