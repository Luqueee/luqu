# Public API: @tinfra/core

<!-- Changes require maintainer review. -->

## dist/index.d.ts

```text
export { defineProject } from './project/index.js';
export type { ProjectDefinition } from './project/index.js';
```

## dist/project/define.d.ts

```text
export interface ProjectDefinition<TServices extends Readonly<Record<string, unknown>>> {
    readonly services: TServices;
}
export declare function defineProject<const TServices extends Readonly<Record<string, unknown>>>(services: TServices): ProjectDefinition<TServices>;
```

## dist/project/index.d.ts

```text
export { defineProject } from './define.js';
export type { ProjectDefinition } from './define.js';
```
