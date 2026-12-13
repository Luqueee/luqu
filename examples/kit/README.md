# kit

The script an assistant writes to set a project up with [`@tinfra/kit`](../../packages/kit): `setup.ts` reads the facts of the project (`inspect`), decides how it starts, validates the manifest, writes `tinfra.config.ts` and checks with `probe` that it starts. [sample](sample) is a small Node server that needs a `GREETING` variable.

```sh
bun run build
bun examples/kit/setup.ts path/to/a/copy/of/sample
```

Run it on a copy: it creates `tinfra.config.ts` in the project. `tests/projects/examples/kit-guide.test.ts` does that and then type-checks and starts the generated configuration. The [guide](../../packages/kit/README.md#guide-for-an-assistant) explains each step.
