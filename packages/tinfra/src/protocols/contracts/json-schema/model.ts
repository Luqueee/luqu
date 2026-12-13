export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export interface PortableSchema {
  readonly id: string;
  readonly source: string;
  readonly pointer: string;
  readonly schema: JsonValue;
}
