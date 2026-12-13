# Checkout pilot

The fixture runs an Express orders service and a Fiber billing service on isolated loopback ports. An order is accepted only after billing creates its invoice; the generated clients read the actual billing state. Billing keeps its records in memory for the lifetime of the process. This demonstrates the pilot, not adoption by Kena services.

Run the checkout test from the Tinfra workspace after building its CLI and packages:

```sh
bunx vitest run tests/projects/checkout/checkout.test.ts
```

The test builds the Go discovery helper and billing service with `-mod=readonly`, copies the `.txt` fixtures into a temporary project, then generates contracts and runs `tinfra test` cold and warm. It checks that the cold generation launches the real helper and the warm generation neither launches it again nor rewrites the generated contracts. Both test runs start fresh services and exercise the real HTTP calls.

To run the project manually, copy the `.txt` files without the suffix and the `billing/` directory from `services/` into a directory inside the workspace. Build `packages/tinfra/analyzer/cmd/tinfra-go-discovery` and the copied `billing` directory to absolute executable paths with `go build -mod=readonly -o <absolute-path>`, and set `TINFRA_ANALYZER` and `BILLING_BINARY` to those paths. Temporarily remove the two contract imports and the two `contract` options from `tinfra.config.ts`, run `tinfra generate`, restore them, and run `tinfra test` in that directory.
Set `TINFRA_PILOT_ANALYZER` to an absolute path to a packaged helper to exercise that executable instead of building the helper locally. The launch-counting wrapper still invokes the real helper.
