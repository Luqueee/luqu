# HTTP in a Nestlet OCI workspace

Run one typed HTTP test against the same executable either as a local process or in a Nestlet workspace. The example uses `@nestlet/client` for workspace ownership and waits separately for `/health` before exposing the HTTP URL. Loading or planning the project starts no infrastructure. Nestlet mode never falls back to a local process.

## Prepare the inputs

Use [Nestlet `c6be347`](https://github.com/Luqueee/nestlet/tree/c6be3476f60900385165c168dabf807990f3e334). Build `cargo build --locked -p nestlet-runtime --bin nestlet-host` and follow [the runtime fixture instructions](https://github.com/Luqueee/nestlet/blob/c6be3476f60900385165c168dabf807990f3e334/docs/runtime/README.md#host-grpc-wire-contract) for the kernel, boot disk and initramfs with the matching static `nestlet-oci-prepare` helper. Supply a blank ext4 QCOW2 disk and a writable cache directory. KVM requires Linux x86-64, usable `/dev/kvm`, QEMU, `qemu-img` and `mkfs.ext4`.

Run `bash crates/nestlet-runtime/tests/fixtures/oci/build.sh "$fixture/oci"` from Nestlet, with `fixture` an existing absolute output directory and `oci` a new subdirectory. Verify `SHA256SUMS` from `oci/layout`. For the local run, extract `workload` from the first layer blob into `$fixture` (`tar -xf "$fixture/oci/layout/blobs/sha256/<layer-digest>" -C "$fixture" workload`; the manifest referenced by `index.json` lists that digest). Port 8080 must be free on Linux for this run.

For KVM only, pack [`@nestlet/client` 0.1.0 from the same commit](https://github.com/Luqueee/nestlet/tree/c6be3476f60900385165c168dabf807990f3e334/packages/client), using its Node 24 and protoc 36.2 instructions. Verify the tarball digest and install it only in the example, from the Luqu root:

```sh
archive=/absolute/path/to/nestlet-client-0.1.0.tgz
printf '%s  %s\n' b5c86a60160e6dcdc5d3dafee67f07f254751dc78f355a6c65ead1b7601279c4 "$archive" | sha256sum -c -
npm install --prefix examples/oci-workspace-http --no-save --package-lock=false --ignore-scripts "$archive"
```

Create an input JSON file with absolute paths:

```json
{
  "executable": "/fixtures/nestlet-host",
  "assets": {
    "kernel": "/fixtures/bzImage",
    "initramfs": "/fixtures/initramfs.cpio.gz",
    "bootImage": "/fixtures/base.qcow2",
    "blankDisk": "/fixtures/blank.qcow2",
    "cacheDir": "/fixtures/cache"
  },
  "images": {
    "http": "/fixtures/oci/layout"
  }
}
```

The `assets` object also accepts absolute paths for `qemu`, `qemuImg` and `mkfsExt4`. All inputs must be trusted and supplied up front. No CLI, descriptor file or Nestlet source checkout is used at runtime.

## Run

From the Luqu root, run `bun install --frozen-lockfile && bun run build`, then `cd examples/oci-workspace-http`. Use Node 24 or 26 or newer. With the other mode's variable unset:

```sh
LUQU_OCI_HTTP_WORKLOAD=/fixtures/workload node ../../packages/cli/dist/commands/bin.js test
LUQU_NESTLET_INPUT=/fixtures/input.json node ../../packages/cli/dist/commands/bin.js --verbose test
LUQU_NESTLET_INPUT=/fixtures/input.json bun parallel.ts
```

The last command starts two independent sessions concurrently, checks both HTTP endpoints, and verifies that releasing the first does not interrupt the second. Use a short local `TMPDIR` so its Unix socket paths fit the platform limit.

Use `--verbose` to see the cause of an input, launch or cleanup error. If workspace release cannot be confirmed, the client retains the private host and reports the workspace ID and control socket for diagnosis. Do not remove the private directory or force-stop the host until you have checked the workspaces. This example does not recover from a host crash or make untrusted workloads safe.
