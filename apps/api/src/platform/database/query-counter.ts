import type { Connection } from 'mongoose';
import { AsyncLocalStorage } from 'node:async_hooks';

interface QueryTally {
  count: number;
}

const storage = new AsyncLocalStorage<QueryTally>();

export const QueryCounter = {
  track<T>(fn: () => T): T {
    return storage.run({ count: 0 }, fn);
  },

  current(): number | undefined {
    return storage.getStore()?.count;
  },

  observe(connection: Connection): Connection {
    connection.getClient().on('commandStarted', () => {
      const tally = storage.getStore();
      if (tally) tally.count += 1;
    });
    return connection;
  },
};
