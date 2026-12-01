import { Types } from 'mongoose';
import { inKeyOrder, LoaderKey, RequestLoaders } from './request-loaders.js';

interface Row {
  _id: Types.ObjectId;
  name: string;
}

const ROW_BY_ID = new LoaderKey<Types.ObjectId, Row | null>('rowById');

describe('RequestLoaders', () => {
  it('returns the same loader for the same key', () => {
    const loaders = new RequestLoaders();
    const batch = vi.fn((ids: readonly Types.ObjectId[]) =>
      Promise.resolve(ids.map(() => null)),
    );

    expect(loaders.get(ROW_BY_ID, batch)).toBe(loaders.get(ROW_BY_ID, batch));
  });

  it('batches loads made in the same tick into one call, deduplicating ids', async () => {
    const loaders = new RequestLoaders();
    const id = new Types.ObjectId();
    const other = new Types.ObjectId();
    const batch = vi.fn((ids: readonly Types.ObjectId[]) =>
      Promise.resolve(ids.map(key => ({ _id: key, name: key.toHexString() }))),
    );
    const loader = loaders.get(ROW_BY_ID, batch);

    await Promise.all([
      loader.load(id),
      loader.load(new Types.ObjectId(id.toHexString())),
      loader.load(other),
    ]);

    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0]?.[0].map(String)).toEqual([
      String(id),
      String(other),
    ]);
  });

  it('does not share loaders between instances', async () => {
    const id = new Types.ObjectId();
    const batch = vi.fn((ids: readonly Types.ObjectId[]) =>
      Promise.resolve(ids.map(() => null)),
    );

    await new RequestLoaders().get(ROW_BY_ID, batch).load(id);
    await new RequestLoaders().get(ROW_BY_ID, batch).load(id);

    expect(batch).toHaveBeenCalledTimes(2);
  });
});

describe('inKeyOrder', () => {
  it('orders rows by key and fills missing keys with null', () => {
    const [a, b, missing] = [
      new Types.ObjectId(),
      new Types.ObjectId(),
      new Types.ObjectId(),
    ];
    const rows: Row[] = [
      { _id: b, name: 'b' },
      { _id: a, name: 'a' },
    ];

    const ordered = inKeyOrder([a, missing, b], rows, row => row._id);

    expect(ordered.map(row => row?.name ?? null)).toEqual(['a', null, 'b']);
  });
});
