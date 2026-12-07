import { Metadata as GrpcMetadata } from '@grpc/grpc-js';
import type { Metadata } from './model';

export function toGrpcMetadata(values: Metadata | undefined): GrpcMetadata {
  const metadata = new GrpcMetadata();
  for (const [key, entries] of Object.entries(values ?? {})) {
    for (const entry of entries)
      metadata.add(key, typeof entry === 'string' ? entry : Buffer.from(entry));
  }
  return metadata;
}

export function fromGrpcMetadata(metadata: GrpcMetadata): Metadata {
  return Object.fromEntries(Object.keys(metadata.getMap()).map((key) => [key, metadata.get(key)]));
}
