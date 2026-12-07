import type { PortableContract } from '../portable';

export type RpcScalarType =
  | 'double'
  | 'float'
  | 'int64'
  | 'uint64'
  | 'int32'
  | 'fixed64'
  | 'fixed32'
  | 'bool'
  | 'string'
  | 'bytes'
  | 'uint32'
  | 'sfixed32'
  | 'sfixed64'
  | 'sint32'
  | 'sint64';

export interface PortableRpcField {
  readonly name: string;
  readonly jsonName: string;
  readonly number: number;
  readonly type:
    | { readonly kind: 'scalar'; readonly scalar: RpcScalarType }
    | { readonly kind: 'message' | 'enum'; readonly name: string };
  readonly cardinality: 'optional' | 'required' | 'repeated';
  readonly presence: 'implicit' | 'explicit';
  readonly proto3Optional: boolean;
  readonly oneof?: string;
  readonly packed?: boolean;
  readonly defaultValue?: string;
}
export interface PortableRpcMessage {
  readonly name: string;
  readonly file: string;
  readonly syntax: 'proto2' | 'proto3';
  readonly fields: readonly PortableRpcField[];
  readonly oneofs: readonly string[];
  readonly reservedNames: readonly string[];
  readonly reservedRanges: readonly { readonly start: number; readonly endExclusive: number }[];
  readonly mapEntry: boolean;
}
export interface PortableRpcEnumValue {
  readonly name: string;
  readonly number: number;
}
export interface PortableRpcEnum {
  readonly name: string;
  readonly syntax: 'proto2' | 'proto3';
  readonly file: string;
  readonly allowAlias?: boolean;
  readonly reservedNames: readonly string[];
  readonly reservedRanges: readonly { readonly start: number; readonly endInclusive: number }[];
  readonly values: readonly PortableRpcEnumValue[];
}
export interface PortableRpcMethod {
  readonly name: string;
  readonly file: string;
  readonly fullName: string;
  readonly input: string;
  readonly output: string;
  readonly kind: 'unary' | 'client-streaming' | 'server-streaming' | 'bidirectional-streaming';
}
export interface PortableRpcService {
  readonly name: string;
  readonly file: string;
  readonly methods: readonly PortableRpcMethod[];
}
export interface PortableRpcFile {
  readonly name: string;
  readonly package: string;
  readonly goPackage?: string;
  readonly syntax: 'proto2' | 'proto3';
  readonly dependencies: readonly string[];
  readonly publicDependencies: readonly number[];
  readonly weakDependencies: readonly number[];
  readonly optionDependencies: readonly string[];
}
export interface PortableRpcContract extends PortableContract<'grpc'> {
  readonly version: 1;
  readonly files: readonly PortableRpcFile[];
  readonly services: readonly PortableRpcService[];
  readonly messages: readonly PortableRpcMessage[];
  readonly enums: readonly PortableRpcEnum[];
}
