import {
  ArgsType,
  Field,
  Int,
  type ComplexityEstimator,
} from '@nestjs/graphql';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

@ArgsType()
export class PageArgs {
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  first?: number | null;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  after?: string | null;
}

export const perPageComplexity: ComplexityEstimator = ({
  args,
  childComplexity,
}) =>
  ((args.first as number | null | undefined) ?? DEFAULT_PAGE_SIZE) *
  childComplexity;
