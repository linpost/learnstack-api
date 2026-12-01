import type { z } from 'zod';

type JsonSchema = z.core.JSONSchema._JSONSchema;

export function sampleFromSchema(schema: JsonSchema): unknown {
  if (typeof schema === 'boolean') return null;
  if (schema.const !== undefined) return schema.const;
  if (schema.enum) return schema.enum[0];
  switch (primaryType(schema.type)) {
    case 'object':
      return Object.fromEntries(
        Object.entries(schema.properties ?? {}).map(([key, property]) => [
          key,
          sampleFromSchema(property),
        ]),
      );
    case 'array':
      return Array.from({ length: Math.max(schema.minItems ?? 1, 1) }, () =>
        sampleFromSchema(itemSchema(schema.items)),
      );
    case 'string':
      return 'sample'.padEnd(schema.minLength ?? 0, '.');
    case 'integer':
    case 'number':
      return schema.minimum ?? 0;
    case 'boolean':
      return false;
    default:
      return null;
  }
}

function primaryType(type: string | string[] | undefined): string | undefined {
  return Array.isArray(type) ? type.find(name => name !== 'null') : type;
}

function itemSchema(items: JsonSchema | JsonSchema[] | undefined): JsonSchema {
  return (Array.isArray(items) ? items[0] : items) ?? true;
}
