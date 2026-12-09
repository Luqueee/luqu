import { needsOf, portLike } from '../../facts';
import type { Detection, Detector, PortSetting, Start } from '../../facts';
import { envReads, sources, withoutDefault } from '../scan';

const servers = /^\s*(?:actix-web|axum|rocket|warp|hyper|tonic|poem)\b/m;

function rustHints(
  binary: boolean,
  server: boolean,
  lib: boolean,
): NonNullable<Detection['hints']> {
  if (binary) return [{ kind: 'service', evidence: 'has a binary target' }];
  if (lib) return [{ kind: 'library', evidence: 'src/lib.rs and no binary target' }];
  return server ? [{ kind: 'service', evidence: 'depends on a Rust web framework' }] : [];
}

/** `Cargo.toml`: binaries, a web framework or a library-only crate, and `env::var` reads. */
export const rust: Detector = async (files) => {
  const manifest = await files.read('Cargo.toml');
  if (manifest === undefined) return {};
  const bins = files.paths.filter(
    (path) => path === 'src/main.rs' || /^src\/bin\/[\w-]+\.rs$/.test(path),
  );
  const code = await sources(files, ['.rs'], /(?:^|\/)tests\//);
  const starts: Start[] = bins.map((path) => ({
    via:
      path === 'src/main.rs'
        ? 'cargo run'
        : `cargo run --bin ${/\/([\w-]+)\.rs$/.exec(path)?.[1] ?? ''}`,
    file: path,
    buildsFirst: true,
  }));
  const reads = envReads(
    code.map((file) => file.text),
    /env::var\(\s*"(\w+)"\s*\)(\s*\.\s*unwrap_or\w*)?/g,
  );
  const ports: PortSetting[] = code.flatMap((file) =>
    [...file.text.matchAll(/env::var\(\s*"(\w+)"\s*\)\s*\.\s*unwrap_or\w*\(\s*"?(\d+)/g)]
      .filter((match) => portLike(match[1] ?? ''))
      .map((match) => ({ name: match[1] ?? '', default: Number(match[2]), file: file.path })),
  );
  const server = servers.test(manifest);
  const hasLib = files.paths.includes('src/lib.rs');
  return {
    found: ['Cargo.toml'],
    starts,
    portSettings: ports,
    requiredEnv: withoutDefault(reads),
    needs: needsOf(manifest.split('\n')),
    hints: rustHints(starts.length > 0, server, hasLib),
  };
};
