import type { Type } from '@nestjs/common';
import { Field, ObjectType } from '@nestjs/graphql';
import type { Types } from 'mongoose';
import { DEFAULT_PAGE_SIZE, type PageArgs } from './page.args.js';
import { decodeCursor, encodeCursor, type CursorPosition } from './cursor.js';

@ObjectType()
export class PageInfo {
  @Field()
  hasNextPage!: boolean;

  @Field(() => String, { nullable: true })
  endCursor!: string | null;
}

export interface Edge<T> {
  cursor: string;
  node: T;
}

export interface ConnectionOf<T> {
  edges: Edge<T>[];
  pageInfo: PageInfo;
}

export function Connection<T>(node: Type<T>): Type<ConnectionOf<T>> {
  @ObjectType(`${node.name}Edge`)
  abstract class EdgeType {
    @Field()
    cursor!: string;

    @Field(() => node)
    node!: T;
  }

  @ObjectType({ isAbstract: true })
  abstract class ConnectionType {
    @Field(() => [EdgeType])
    edges!: EdgeType[];

    @Field(() => PageInfo)
    pageInfo!: PageInfo;
  }

  return ConnectionType as unknown as Type<ConnectionOf<T>>;
}

export interface PageRequest {
  first: number;
  after?: CursorPosition;
}

export function pageRequest(args: PageArgs): PageRequest {
  return {
    first: args.first ?? DEFAULT_PAGE_SIZE,
    after: args.after == null ? undefined : decodeCursor(args.after),
  };
}

export function afterCursor(
  field: string,
  after?: CursorPosition,
): Record<string, unknown> {
  if (!after) return {};
  return {
    [field]: { $lte: after.sortValue },
    $or: [{ [field]: { $lt: after.sortValue } }, { _id: { $lt: after.id } }],
  };
}

export function newestFirst(field: string): Record<string, -1> {
  return { [field]: -1, _id: -1 };
}

export function toConnection<T extends { _id: Types.ObjectId }>(
  rows: T[],
  page: PageRequest,
  sortValue: (row: T) => Date,
): ConnectionOf<T> {
  const nodes = rows.slice(0, page.first);
  const edges = nodes.map(node => ({
    cursor: encodeCursor(sortValue(node), node._id),
    node,
  }));
  return {
    edges,
    pageInfo: {
      hasNextPage: rows.length > page.first,
      endCursor: edges.at(-1)?.cursor ?? null,
    },
  };
}

export function emptyConnection<T>(): ConnectionOf<T> {
  return { edges: [], pageInfo: { hasNextPage: false, endCursor: null } };
}
