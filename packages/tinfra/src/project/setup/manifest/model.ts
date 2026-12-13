/** An output of another binding, such as `ref('mongo', 'host')`. */
export interface Ref {
  readonly kind: 'ref';
  readonly binding: string;
  readonly output: string;
}

/** A value read from the environment of the process that runs the tests. It is never written down. */
export interface Secret {
  readonly kind: 'secret';
  readonly name: string;
}

/** A literal string, an output of another binding, or a secret. */
export type Value = string | Ref | Secret;

/** When a binding counts as ready; the same shapes `tinfra` accepts. */
export type Ready =
  | { readonly type: 'http'; readonly path: string; readonly timeoutMs?: number }
  | { readonly type: 'tcp'; readonly timeoutMs?: number }
  | {
      readonly type: 'exec';
      readonly command: readonly string[];
      readonly timeoutMs?: number;
    }
  | { readonly type: 'started'; readonly settleMs?: number };

/** An image built from a Dockerfile; paths are relative to the project. */
export interface ImageBuild {
  readonly context: string;
  /** Relative to `context`. */
  readonly dockerfile?: string;
  readonly target?: string;
  readonly args?: Readonly<Record<string, string>>;
}

/** A generated typed web client; the browser driver is always an explicit choice. */
export interface WebClientSpec {
  readonly driver: 'playwright' | 'puppeteer';
}

/** A program the project starts itself. Its only output is `url`. */
export interface ServiceSpec {
  /** Working directory, relative to the project. */
  readonly cwd?: string;
  /** Existing fixed listening port; omit for placeholder allocation or announced readiness. */
  readonly port?: number;
  readonly command: readonly string[];
  /** With no fixed port, `{port}` in `command` or `env` is replaced by a free port. */
  readonly env?: Readonly<Record<string, Value>>;
  readonly ready: Ready;
  /** Selects a web driver for the generated test-scoped client; discovery supplies the model. */
  readonly webClient?: WebClientSpec;
}

/** A container from an image or from a Dockerfile of the project. */
export interface ContainerSpec {
  readonly image?: string;
  readonly build?: ImageBuild;
  /** Port inside the container to publish. */
  readonly port?: number;
  readonly env?: Readonly<Record<string, Value>>;
  readonly command?: readonly string[];
  readonly ready?: Ready;
  /** Extra outputs as templates over `{host}`, `{port}` and `{address}`. */
  readonly expose?: Readonly<Record<string, string>>;
}

/** A database Tinfra has a resource for (`postgres`, `redis`). Its outputs are `url`, `host`, `port`, `address`. */
export interface DatabaseSpec {
  readonly engine: string;
  readonly image?: string;
  readonly database?: string;
  /** A private copy per test or per test file. */
  readonly isolate?: 'test' | 'suite';
}

/** One named thing the project needs running. */
export type Binding = { readonly name: string } & (
  | ({ readonly kind: 'service' } & ServiceSpec)
  | ({ readonly kind: 'container' } & ContainerSpec)
  | ({ readonly kind: 'database' } & DatabaseSpec)
);

/** The environment of a project as data. The agent fills it in; the kit validates and renders it. */
export interface Manifest {
  /** The format; `write` refuses a version it does not know. */
  readonly version: 1;
  readonly bindings: readonly Binding[];
}

/** What is wrong with a manifest, and what to change. */
export interface Problem {
  readonly code: string;
  readonly message: string;
  readonly hint: string;
}
