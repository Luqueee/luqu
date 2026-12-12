import type { StandardSchemaV1 } from '@standard-schema/spec';
import { HttpValidationError } from './errors';

export async function validate<TSchema extends StandardSchemaV1>(
  schema: TSchema,
  value: unknown,
  phase: 'request' | 'response',
): Promise<StandardSchemaV1.InferOutput<TSchema>> {
  const result = await schema['~standard'].validate(value);
  if (result.issues) throw new HttpValidationError(phase, result.issues);
  return result.value;
}
