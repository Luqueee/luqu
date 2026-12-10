# React Router server rendering

This standalone React Router Framework 7.14.2 example renders a fresh ID from a server loader and an initial greeting, then hydrates a name input and greeting button. Its reviewed `web-contract.json` declares the page and semantic locators. Luqu starts the application's npm script and injects a test-scoped browser client; tests use `site.client`, not generated imports. The binding and model are named `routerSite` so their generated type registration does not collide with the Next.js example's `site`.

## Install and run

Use Node.js 24 or Node.js 26 or newer (Vitest 5.1.2 does not support Node 25), npm, Bun 1.4.2, Go 1.27 or newer, and a platform supported by React Router 7.14.2 and Playwright's Chromium. The Luqu packages in this checkout are version `0.0.0`; build and pack them using the distribution smoke tooling. From the repository root, choose new, empty absolute paths for the artifacts and isolated consumer:

```sh
export PACK_DIR=/absolute/path/to/packed-luqu-artifacts
export EXAMPLE_DIR=/absolute/path/to/a/new/react-router-ssr-consumer
mkdir -p "$PACK_DIR" "$EXAMPLE_DIR"
bun install --frozen-lockfile
bun run build:clean
bun tooling/distribution/src/consumer/smoke.ts "$PACK_DIR"
PLATFORM="$(node -p "process.platform + '-' + process.arch")"
tar -C examples/react-router-ssr --exclude=node_modules --exclude=.react-router --exclude=build --exclude=.luqu -cf - . | tar -C "$EXAMPLE_DIR" -xf -
cd "$EXAMPLE_DIR"
npm install --no-audit --no-fund "$PACK_DIR"/luqu-*.tgz "$PACK_DIR/discovery-go-$PLATFORM-0.0.0.tgz"
npx playwright-core install chromium
npx luqu generate routerSite
npx luqu generate routerSite --check
npx luqu test home.test.ts
```

Create the consumer-local TypeScript configuration and typecheck after the test:

```sh
node -e "require('node:fs').writeFileSync('tsconfig.json', JSON.stringify({compilerOptions:{target:'ES2023',lib:['ES2023','DOM','DOM.Iterable','ESNext.Disposable'],module:'ESNext',moduleResolution:'bundler',strict:true,noUncheckedIndexedAccess:true,exactOptionalPropertyTypes:true,noImplicitOverride:true,noImplicitReturns:true,noFallthroughCasesInSwitch:true,noUnusedLocals:true,noUnusedParameters:true,verbatimModuleSyntax:true,isolatedModules:true,forceConsistentCasingInFileNames:true,skipLibCheck:false,jsx:'react-jsx',types:['node'],noEmit:true},include:['**/*.ts','**/*.tsx','.luqu/routerSite/registry.d.ts'],exclude:['node_modules','build','.react-router']},null,2)+'\\n')"
npx tsc --noEmit
```

The smoke command also runs distribution consumer checks and packs both supported Go analyzer platforms; the install selects only the current platform's analyzer. Analyzer artifacts are currently available for `linux-x64` and `darwin-arm64`; other platforms cannot use these instructions unchanged. Install all non-platform Luqu tarballs together so the CLI and transitive workspace packages resolve to local artifacts, not registry copies. Check `package-lock.json` for local `file:` resolutions for the Luqu packages and `npm ls` for the installed dependency tree. `@luqu/kit` is a transitive CLI dependency, not an application or configuration dependency. The Playwright peer and Chromium are explicit prerequisites; the driver does not download the browser. Playwright may require additional operating-system libraries.

`luqu generate` writes `.luqu/routerSite/web.ts`, the model registration and its ownership manifest; do not edit them. Generation and `--check` do not start the application. The test must run through `luqu test`, not directly through Vitest, so Luqu can acquire and release the service and test-scoped client. React Router creates `.react-router/` during development. The install steps above create the consumer-local TypeScript configuration and typecheck after the test; regenerate the model before typechecking whenever the contract changes.

`home.types.ts` checks that declared identifiers typecheck without importing generated artifacts. To verify undeclared identifiers externally, add this temporary file and run the compiler; it must report errors for both calls:

```sh
cat > luqu-negative.ts <<'EOF'
import type { WebClient, WebModels } from '@luqu/web';
export async function rejectsUndeclared(client: WebClient<WebModels['routerSite']>) {
  const home = await client.open('home');
  await home.text('undeclared');
  await client.open('undeclared');
}
EOF
if npx tsc --noEmit; then
  rm luqu-negative.ts
  echo "Expected undeclared identifiers to fail typechecking" >&2
  exit 1
fi
rm luqu-negative.ts
```

To verify a removed identifier, remove `heading` from the `home` page's `elements` in `web-contract.json`, run `npx luqu generate routerSite`, and run `npx tsc --noEmit`; it must report an error at `home.types.ts`'s `home.text('heading')` call. Restore the contract and regenerate afterward. Do these mutation checks only in the isolated consumer. Regenerate the model before typechecking whenever the contract changes.

In the repository, `bun run lint`, `bun run typecheck`, and `bun run verify:fast` build the packages as needed and generate both this example's model and the Next.js model before type-aware checks. The root TypeScript configuration includes both registrations. Generation preserves unowned files and rejects ownership conflicts; it never starts the application.

The `dev` script fixes the server to `127.0.0.1:3101`, and the Luqu service declares that same port. If it is occupied, startup fails instead of intentionally reusing that server. The default CLI error is generic (`Resource routerSite failed during acquire`); run `npx luqu --verbose test home.test.ts` to see the underlying conflict. Free the port before running the test. The pre-start check cannot reserve the port: another process could bind it between the check and startup. Luqu stops the process it started when the session ends; it does not stop an existing listener.

## Evidence and limits

The JSON contract is reviewed input, not a crawl. The tests inspect two raw SSR responses for fresh IDs and initial content, then exercise the hydrated greeting, blank names and page isolation through the injected client. `npx luqu discover-web` can report static route evidence without starting the app; it does not update the contract or establish that a route is reachable. Live observation requires explicit consent, runs normal page JavaScript and network requests, and may have incomplete coverage; its observed facts are not authoritative declarations. The browser request log cannot observe requests made by the server while rendering SSR. This example does not verify server-side network traffic or other browsers, framework versions, or platforms.
