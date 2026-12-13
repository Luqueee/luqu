# Public API: @tinfra/core

<!-- Changes require maintainer review. -->

## dist/index.d.ts

```text
export { defineProject } from './project.js';
export type { ProjectDefinition } from './project.js';
```

## dist/project.d.ts

```text
export interface ProjectDefinition<TServices extends Readonly<Record<string, unknown>>> {
    readonly services: TServices;
}
export declare function defineProject<const TServices extends Readonly<Record<string, unknown>>>(services: TServices): ProjectDefinition<TServices>;
```
