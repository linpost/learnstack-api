import { Types } from 'mongoose';
import { BadUserInputError } from '~/platform/errors/domain-errors.js';
import {
  afterCursor,
  emptyConnection,
  newestFirst,
  pageRequest,
  toConnection,
} from './connection.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { DEFAULT_PAGE_SIZE } from './page.args.js';

interface Row {
  _id: Types.ObjectId;
  createdAt: Date;
}

function rows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    _id: new Types.ObjectId(),
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, count - i)),
  }));
}

describe('pageRequest', () => {
  it('defaults the page size and has no cursor', () => {
    expect(pageRequest({})).toEqual({
      first: DEFAULT_PAGE_SIZE,
      after: undefined,
    });
  });

  it('treats null arguments as absent', () => {
    expect(pageRequest({ first: null, after: null })).toEqual({
      first: DEFAULT_PAGE_SIZE,
      after: undefined,
    });
  });

  it('decodes the cursor', () => {
    const [row] = rows(1) as [Row];

    const page = pageRequest({
      first: 5,
      after: encodeCursor(row.createdAt, row._id),
    });

    expect(page.first).toBe(5);
    expect(page.after?.id.equals(row._id)).toBe(true);
    expect(page.after?.sortValue).toEqual(row.createdAt);
  });

  it('rejects a bad cursor as user input', () => {
    expect(() => pageRequest({ after: 'nope' })).toThrow(BadUserInputError);
  });
});

describe('afterCursor', () => {
  it('adds no filter on the first page', () => {
    expect(afterCursor('createdAt')).toEqual({});
  });

  it('bounds the sort field and breaks ties on _id', () => {
    const sortValue = new Date();
    const id = new Types.ObjectId();

    expect(afterCursor('createdAt', { sortValue, id })).toEqual({
      createdAt: { $lte: sortValue },
      $or: [{ createdAt: { $lt: sortValue } }, { _id: { $lt: id } }],
    });
  });
});

describe('newestFirst', () => {
  it('sorts on the field, then _id, both descending', () => {
    expect(newestFirst('enrolledAt')).toEqual({ enrolledAt: -1, _id: -1 });
  });
});

describe('toConnection', () => {
  const page = { first: 3 };

  it('drops the extra row and reports a next page', () => {
    const fetched = rows(4);

    const connection = toConnection(fetched, page, row => row.createdAt);

    expect(connection.edges.map(edge => edge.node)).toEqual(
      fetched.slice(0, 3),
    );
    expect(connection.pageInfo.hasNextPage).toBe(true);
  });

  it('points endCursor at the last returned row', () => {
    const fetched = rows(4);

    const { pageInfo } = toConnection(fetched, page, row => row.createdAt);

    const end = decodeCursor(pageInfo.endCursor ?? '');
    expect(end.id.equals(fetched[2]?._id ?? new Types.ObjectId())).toBe(true);
  });

  it('reports no next page when the rows fit', () => {
    const connection = toConnection(rows(3), page, row => row.createdAt);

    expect(connection.edges).toHaveLength(3);
    expect(connection.pageInfo.hasNextPage).toBe(false);
  });

  it('has a null endCursor when there are no rows', () => {
    expect(toConnection([], page, (row: Row) => row.createdAt)).toEqual(
      emptyConnection(),
    );
  });
});
