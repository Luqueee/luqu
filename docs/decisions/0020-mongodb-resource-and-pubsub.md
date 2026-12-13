# 0020 — A MongoDB resource and publish/subscribe on key-value stores

Status: proposed; accepted when the maintainer approves the PR that introduces it. Phase 1 (publish/subscribe) is implemented on `feat/keyvalue-pubsub`; phase 2 (`mongo()` and `DocumentClient`) on `feat/mongo-resource`. Builds on the `databases` runtime (relational and key-value clients) and ADR 0019's habit of letting a test act as the other peer.

## Context

The Kena sandbox (`labs/tinfra-poc`) needed two things from the data layer that Tinfra does not have, and covered both by hand:

- **MongoDB.** It is a plain `container({ image: 'mongo:7', port: 27017, env: … })`: Tinfra waits for the port, nothing more, and the credentials and the URL are assembled by the test. The test also needs to write a document no HTTP route creates (`globals`, the singleton that api-db only updates), so `seed.ts` imports the `mongodb` driver, builds a URL by hand and inserts. Every project with a Mongo dependency repeats that.
- **Publish/subscribe.** Kena's Core publishes Discord events on Redis channels named `<EVENT>:<module>`, one message per subscribed module. The fake Core finds the subscribers with `PUBSUB CHANNELS INTERACTION_CREATE:*`, publishes to each, and retries until the module has subscribed. It imports `ioredis` for that, although the resource already offers a `KeyValueClient`: that client has `get`, `set`, `delete`, `exists` and `count`, by design nothing else.

Both are the same kind of gap: the resource starts, and the test then has to bring its own driver to do the one thing the test is about.

## Decision

Two additions, in this order.

### 1. Publish/subscribe on `KeyValueClient`

```ts
const bus = env.redisPubsub.client;                          // the existing KeyValueClient, of a `store: true` binding
await bus.channels('INTERACTION_CREATE:*');                  // active channels that match a glob
const reached = await bus.publish('INTERACTION_CREATE:greeter', JSON.stringify(event)); // subscribers that received it
await using inbox = await bus.subscribe(['GUILD_CREATE:*']); // channels or glob patterns
for await (const { channel, message } of inbox) { … }        // iterate once; dispose ends it
```

- `subscribe` resolves **after** the store confirms the subscription, so a message published next is not lost. Messages are strings, like values.
- A subscription uses its own connection (a Redis connection in subscriber mode cannot run other commands) and closes with it. Disposing the client closes the subscriptions it opened.
- Arguments are checked before the driver, like every other command (non-empty channel, string message, at least one channel).
- A driver without publish/subscribe fails the call with a message that says so; Redis is the only driver today.
- Publishing is a write: the same rule as `set` applies, only resources Tinfra starts offer the client, so a borrowed bus is never published to.

### 2. A `mongo()` resource and a document client

```ts
tinfra.bind('mongo', mongo({ username: 'sandbox', password: 'sandbox' }), {
  documents: { database: 'kena_sandbox' },
});
await env.mongo.documents.insert('globals', { main_bot_id: botId, schema_version: 18 });
await env.mongo.documents.find('bots', { bot_id: botId });
```

- The resource starts `mongo:7` (override with `image`), with root credentials when given, and is ready when the _final_ server answers `ping`: the probe runs `mongosh` against the container's own address, which the temporary server of the first start (loopback only) does not bind, so it cannot answer early. Outputs: `host`, `port`, `url` (`mongodb://user:pass@host:port/?authSource=admin`, credentials encoded).
- `DocumentClient` follows the two existing clients: a short list of commands checked before the driver and no escape hatch. `get(collection, filter)`, `find(collection, filter?)`, `count(collection, filter?)`, `insert(collection, document)`. Filters are equality on top-level fields. There is no update, delete or aggregation, as in `RelationalClient`.
- Documents are `unknown` by default. An optional Standard Schema per collection (`documents: { database, collections: { bots: botSchema } }`) types the reads and validates inserts, because a fixture that does not match the real shape is the usual way a sandbox test lies.
- Like the other clients it is offered only for resources Tinfra starts.
- The `mongodb` driver is a dependency of `tinfra`, loaded lazily like `pg`, `mysql2` and `ioredis`, so importing Tinfra does not load it. (An earlier draft of this ADR said optional peer; the other drivers are plain dependencies, and one convention is simpler.)

## Phases

1. Publish/subscribe on `KeyValueClient` and the Redis driver; the lab's fake Core drops `ioredis`. **Done:** `src/runtime/databases/keyvalue/{pubsub,subscription}.ts`, the optional `publish`/`channels`/`subscribe` of the key-value port, the Redis driver, and conformance checks (run against Redis, Valkey and Dragonfly).
2. `mongo()` and `DocumentClient`; the lab drops the `container()` binding and `seed.ts` imports no driver. **Done:** `src/runtime/databases/documents` (port, client, source, conformance), `src/infrastructure/drivers/mongodb`, `src/infrastructure/resources/document/mongo.ts`, the `documents` binding option and the `document` family of the architecture policy.

## Out of scope

Updates, deletes, aggregation pipelines, change streams, transactions and replica sets (Kena's Mongo is a standalone). Redis Streams (the greeter's captcha consumer uses them, so they are the next candidate), Cluster and Sentinel. Schema introspection for Mongo.

## Risks

- Every client widens a surface the project has to keep conformant; the existing `conformance.ts` per kind must cover the new commands before a driver ships.
- A subscription is a long-lived connection inside the test process: a test that never disposes it leaks it. `await using` and the scope that built the client are the two ways it ends; the guide says so.
- Delivery is at most once: a message published while nobody is subscribed is gone. A test that needs ordering between publish and subscribe must subscribe first, which `subscribe` resolving after confirmation makes simple.
- An optional schema invites projects to copy production shapes into fixtures; the schema is for catching drift, and the guide says that too.

## Alternatives considered

- **Keep a driver in the test.** It works, it is what the lab does, and every project repeats the URL, the readiness and the cleanup.
- **A generic `command()` on the clients.** It covers both gaps at once and removes the guarantee that the client offers nothing outside a short, checked list.
- **A separate PubSub resource.** Redis is one process: a second resource would need to point at the first, and the test would hold two clients for one server.
