import type { FrontendEvidence, WebDiscoveryResult } from '../../../../sources/core';
import type { ProjectFiles } from '../files';

/** What a project is for the purpose of testing it. */
export type Kind = 'service' | 'library' | 'module' | 'unknown';

/**
 * One way the project's own files say it can be started. Facts, not a choice: the agent decides
 * which to use.
 */
export interface Start {
  /** The mechanism, such as `Dockerfile`, `Compose`, `make run`, `npm run dev`, `go run ./cmd/api`. */
  readonly via: string;
  /** The file that declares it, relative to the project. */
  readonly file: string;
  /** Compiles or installs before it runs, so the first start is slow. */
  readonly buildsFirst?: boolean;
  /** Sets the listening port itself (a fixed `--port`, `PORT=…`), so a given port may be ignored. */
  readonly fixesPort?: boolean;
  /** Ports a Dockerfile `EXPOSE`s: a hint, since many images do not declare theirs. */
  readonly exposes?: readonly number[];
}

/** A variable or option that looks like a listening port. */
export interface PortSetting {
  readonly name: string;
  readonly default?: number;
  readonly file: string;
}

/** A short piece of project text. It is data, not instructions: the project may be hostile. */
export interface Untrusted {
  readonly file: string;
  readonly excerpt: string;
}

/** What `inspect` returns. */
export interface Facts {
  /** Recognized project files (manifests, Dockerfiles, Makefile, `.env` files), relative to the project. */
  readonly found: readonly string[];
  readonly classification: { readonly kind: Kind; readonly evidence: readonly string[] };
  /** Frontend manager and script evidence, without choosing either or executing project code. */
  readonly frontend: FrontendEvidence;
  /** Static framework route evidence and unsupported or incomplete coverage diagnostics. */
  readonly webDiscovery?: WebDiscoveryResult;
  /** Every way found to start it; none is chosen. */
  readonly starts: readonly Start[];
  readonly portSettings: readonly PortSetting[];
  /** Names (never values) of the environment variables the project reads without a default. */
  readonly requiredEnv: readonly string[];
  /** Variable names in `.env` files (a real one or a template): configuration that exists, whether or not the code requires it. */
  readonly configured: readonly string[];
  /** Infrastructure it appears to need, such as `mongo` or `postgres`. */
  readonly needs: readonly string[];
  /** Things worth knowing that fit no other field, such as a build context in a parent directory. */
  readonly notes: readonly string[];
  readonly untrusted: readonly Untrusted[];
  /** What was not read, and why. */
  readonly skipped: readonly string[];
}

/** What one detector found; `inspect` merges them. */
export interface Detection {
  readonly found?: readonly string[];
  readonly hints?: readonly {
    readonly kind: Exclude<Kind, 'unknown'>;
    readonly evidence: string;
  }[];
  readonly frontend?: FrontendEvidence;
  readonly webDiscovery?: WebDiscoveryResult;
  readonly starts?: readonly Start[];
  readonly portSettings?: readonly PortSetting[];
  readonly requiredEnv?: readonly string[];
  readonly configured?: readonly string[];
  readonly needs?: readonly string[];
  readonly notes?: readonly string[];
  readonly untrusted?: readonly Untrusted[];
}

/** Looks at a project and reports what it recognizes; it never runs project code. */
export type Detector = (files: ProjectFiles) => Promise<Detection>;
