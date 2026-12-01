import DataLoader from 'dataloader';

export type BatchFn<K, V> = (keys: readonly K[]) => Promise<V[]>;

export class LoaderKey<K, V> {
  declare private readonly types: (key: K) => V;

  constructor(readonly name: string) {}
}

export class RequestLoaders {
  private readonly loaders = new Map<LoaderKey<never, unknown>, unknown>();

  get<K, V>(
    key: LoaderKey<K, V>,
    batch: BatchFn<K, V>,
  ): DataLoader<K, V, string> {
    const existing = this.loaders.get(key);
    if (existing) return existing as DataLoader<K, V, string>;
    const loader = new DataLoader<K, V, string>(batch, { cacheKeyFn: String });
    this.loaders.set(key, loader);
    return loader;
  }
}

export function inKeyOrder<K, V>(
  keys: readonly K[],
  rows: readonly V[],
  keyOf: (row: V) => K,
): Array<V | null> {
  const byKey = new Map(rows.map(row => [String(keyOf(row)), row]));
  return keys.map(key => byKey.get(String(key)) ?? null);
}
