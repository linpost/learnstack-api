import type { GraphQLFormattedError } from 'graphql';
import { unwrapResolverError } from '@apollo/server/errors';
import {
  DomainError,
  type ErrorCode,
} from '~/platform/errors/domain-errors.js';
import { BadRequestException } from '@nestjs/common';

const NEST_TO_DOMAIN_CODE: Record<string, ErrorCode> = {
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
};

const GRAPHQL_REQUEST_ERRORS = new Set([
  'GRAPHQL_PARSE_FAILED',
  'GRAPHQL_VALIDATION_FAILED',
  'BAD_USER_INPUT',
]);

export function formatError(
  formatted: GraphQLFormattedError,
  error: unknown,
): GraphQLFormattedError {
  const original = unwrapResolverError(error);
  const base = { locations: formatted.locations, path: formatted.path };

  if (original instanceof DomainError) {
    return {
      ...base,
      message: original.message,
      extensions: { code: original.code },
    };
  }

  if (original instanceof BadRequestException) {
    return {
      ...base,
      message: 'Invalid input',
      extensions: {
        code: 'BAD_USER_INPUT',
        details: validationDetails(original),
      },
    };
  }

  const code = String(formatted.extensions?.code);
  const mapped = NEST_TO_DOMAIN_CODE[code];
  if (mapped) {
    return {
      ...base,
      message: formatted.message,
      extensions: { code: mapped },
    };
  }
  if (GRAPHQL_REQUEST_ERRORS.has(code)) {
    return {
      ...base,
      message: formatted.message,
      extensions: { code },
    };
  }

  return {
    message: 'Internal server error',
    path: formatted.path,
    extensions: { code: 'INTERNAL_SERVER_ERROR' },
  };
}

function validationDetails(error: BadRequestException): unknown {
  const response = error.getResponse();
  return typeof response === 'object' && 'message' in response
    ? response.message
    : undefined;
}
