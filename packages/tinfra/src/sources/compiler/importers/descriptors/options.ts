import { isFieldSet } from '@bufbuild/protobuf';
import type { DescMessage, MessageShape } from '@bufbuild/protobuf';

export function validateOptions<TSchema extends DescMessage>(
  options: MessageShape<TSchema> | undefined,
  schema: TSchema,
  allowed: readonly string[],
  where: string,
): void {
  if (!options) return;
  if (options.$unknown?.length) throw new Error(`${where}: unsupported custom options`);
  for (const field of schema.fields) {
    if (!allowed.includes(field.localName) && isFieldSet(options, field)) {
      throw new Error(`${where}: unsupported option ${field.name}`);
    }
  }
}
