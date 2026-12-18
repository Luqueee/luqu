import { external, tinfra } from 'tinfra';
import type { Bindings, Tinfra } from 'tinfra';

const withDb = <B extends Bindings>(t: Tinfra<B>) => t.bind('db', external({ url: 'u' }));
const withCache = <B extends Bindings>(t: Tinfra<B>) => t.bind('cache', external({ url: 'c' }));

// A chain in application order exposes the bindings of every step.
export const stack = tinfra.pipe(withDb).pipe(withCache);
export const started: Promise<AsyncDisposable> = stack.start(['db', 'cache']);
// @ts-expect-error -- not a bound name
void stack.start(['missing']);
