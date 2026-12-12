import { expectTypeOf } from 'vitest';
import type { PortableRpcContract, RpcScalarType } from '@luqu/contracts';
import { importDescriptorSet } from '../../../src/sources';

expectTypeOf(importDescriptorSet('service.pb', { roots: ['.'] })).toEqualTypeOf<
  Promise<PortableRpcContract>
>();
expectTypeOf<RpcScalarType>().toMatchTypeOf<string>();
// @ts-expect-error roots are mandatory
expectTypeOf(() => importDescriptorSet('service.pb', {}));
// @ts-expect-error methods are fully qualified names, not descriptor objects
expectTypeOf(() => importDescriptorSet('service.pb', { roots: ['.'], methods: [123] }));
