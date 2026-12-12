export interface PortableSource {
  readonly id: string;
  readonly sha256: string;
}

export interface PortableContract<TProtocol extends string = string> {
  readonly version: number;
  readonly protocol: TProtocol;
  readonly sources: readonly PortableSource[];
}
