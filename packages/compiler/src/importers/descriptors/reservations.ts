import { isFieldSet } from '@bufbuild/protobuf';
import {
  DescriptorProto_ReservedRangeSchema,
  EnumDescriptorProto_EnumReservedRangeSchema,
} from '@bufbuild/protobuf/wkt';
import type { DescriptorProto, EnumDescriptorProto } from '@bufbuild/protobuf/wkt';

export function messageReservations(item: DescriptorProto, name: string) {
  const reservedRanges = item.reservedRange.map((range) => {
    if (
      range.$unknown?.length ||
      !isFieldSet(range, DescriptorProto_ReservedRangeSchema.field.start) ||
      !isFieldSet(range, DescriptorProto_ReservedRangeSchema.field.end)
    )
      throw new Error(`${name}: invalid message reserved range`);
    if (range.start < 1 || range.end > 536870912 || range.start >= range.end)
      throw new Error(`${name}: invalid message reserved range`);
    return { start: range.start, endExclusive: range.end };
  });
  return { reservedNames: [...item.reservedName], reservedRanges };
}

export function enumReservations(item: EnumDescriptorProto, name: string) {
  const reservedRanges = item.reservedRange.map((range) => {
    if (
      range.$unknown?.length ||
      !isFieldSet(range, EnumDescriptorProto_EnumReservedRangeSchema.field.start) ||
      !isFieldSet(range, EnumDescriptorProto_EnumReservedRangeSchema.field.end) ||
      range.start > range.end
    )
      throw new Error(`${name}: invalid enum reserved range`);
    return { start: range.start, endInclusive: range.end };
  });
  return { reservedNames: [...item.reservedName], reservedRanges };
}
