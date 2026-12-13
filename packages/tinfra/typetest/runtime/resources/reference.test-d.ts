import { expectTypeOf } from 'vitest';
import { ref } from '../../../src/runtime/resources';
import type { Handle, Ref, Resource } from '../../../src/runtime/resources';

declare const database: Resource<{ url: string; token: string }, { database: string }>;
const url = ref(database, 'url');
expectTypeOf(url).toEqualTypeOf<Ref<'url'>>();
expectTypeOf<
  Parameters<typeof ref<{ url: string; token: string }, { database: string }, 'url' | 'token'>>[1]
>().toEqualTypeOf<'url' | 'token'>();
expectTypeOf<'missing'>().not.toMatchTypeOf<
  Parameters<typeof ref<{ url: string; token: string }, { database: string }, 'url' | 'token'>>[1]
>();

declare const handleToDatabase: Handle<{ url: string; token: string }>;
expectTypeOf(ref(handleToDatabase, 'token')).toEqualTypeOf<Ref<'token'>>();
// @ts-expect-error -- the output must exist on the bound resource
ref(handleToDatabase, 'missing');
