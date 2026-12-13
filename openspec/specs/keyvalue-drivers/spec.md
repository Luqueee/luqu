# keyvalue-drivers Specification

## Purpose

Define how a key-value store plugs into Tinfra, as a family of adapters beside the relational one: one specification that every driver implements, the operations of the typed client, the lifecycle the core owns, and the strict shape every driver folder has. One driver serves every server that speaks its protocol. Applicable: [ADR 0013](../../../../docs/decisions/0013-infrastructure-importers-and-database-types.md), the `relational-drivers` capability and "Generalize, do not specialize" in `AGENTS.md`.

## Requirements

### Requirement: Implement a key-value driver as a specification

A key-value technology SHALL be supplied as a specification of Promise operations: `connect`, `close`, `get`, `set`, `delete`, `exists`, `scan` and `ttl`. Tinfra SHALL validate keys, values and options once, in the client, before any driver call, close each connection once, and run everything that needs lifecycle with Effect inside the core. No Effect type SHALL appear in an exported signature, and `AbortSignal` SHALL only be given to `connect`.

#### Scenario: Use a driver that is not Redis

- **WHEN** a test binds a resource whose driver is an in-memory implementation of the specification
- **THEN** `get`, `set`, `delete`, `exists` and `count` behave as they do for Redis, with no change in the client or the runner

#### Scenario: Close once

- **WHEN** a connection is disposed several times
- **THEN** the specification's `close` runs once

### Requirement: Serve every server that speaks a protocol with one driver

A driver SHALL be named for the protocol or capability it speaks, never for one server, so a resource of any compatible server (Redis, Valkey, Dragonfly) takes the same driver as a value and differs only in image, port and readiness. The conformance suite SHALL run against more than one server for the same driver.

#### Scenario: Run one driver against two servers

- **WHEN** the driver's conformance test starts a Redis and a Dragonfly container
- **THEN** the same driver passes the same suite on both with no server-specific branch

### Requirement: Offer a typed client on owned resources only

A resource Tinfra starts that holds keys SHALL offer `client`, with `get(key)` returning `string | undefined`, `set(key, value, { ttlSeconds? })`, `delete(key)`, `exists(key)` and `count(pattern?)`. The client SHALL offer no command outside that list, no schema and no pipeline, and SHALL be unavailable on borrowed resources such as `external()`.

#### Scenario: Write and read a key with a lifetime

- **WHEN** a test sets a key with `ttlSeconds` and reads it
- **THEN** the value is returned, the key expires after the lifetime, and values travel as data, never as command text

#### Scenario: Bind a client to a borrowed store

- **WHEN** a caller asks for a client of an `external()` resource
- **THEN** the environment reports that the resource offers no client

### Requirement: Publish and subscribe on a store that supports it

The client SHALL offer `publish(channel, message)` (the number of subscribers that received it), `channels(pattern?)` and `subscribe(channels)`, which accepts names and glob patterns and resolves only once the store confirms. A driver without publish/subscribe SHALL make these calls fail saying so, and the conformance suite SHALL check them unless told the technology has none.

#### Scenario: Subscribe, then publish

- **WHEN** a test subscribes to a channel and a pattern and then publishes to both
- **THEN** each publish reports one subscriber and the messages arrive in order with their channel

#### Scenario: Nobody is listening

- **WHEN** a message is published to a channel without subscribers
- **THEN** the call returns 0 and the message is not kept

#### Scenario: Dispose

- **WHEN** a subscription or its client is disposed while a reader waits
- **THEN** the iteration ends and the subscriber's connection closes once

#### Scenario: A store without publish/subscribe

- **WHEN** a driver defines none of them and the client is asked to publish
- **THEN** the call fails with a message that the store does not support publish/subscribe

### Requirement: Bound a subscription

A subscription SHALL be read once with `for await`, end when it or its client is disposed, and fail a reader that falls 10 000 messages behind. Arguments of publish and subscribe SHALL be checked before the driver.

#### Scenario: A reader falls behind

- **WHEN** more than 10 000 messages arrive before the reader takes any
- **THEN** the next read fails instead of the queue growing

### Requirement: Keep the key-value family's shape

Each key-value driver folder SHALL contain exactly `index.ts`, `driver.ts`, `errors.ts` and, when it loads a client library lazily, `loader.ts`, with tests mirrored under `test/<driver>/` and a mandatory `conformance.test.ts` that runs the shared suite against real servers. The architecture check SHALL tell the two families apart by their declared family, and a relational driver SHALL still need its dialect and catalog.

#### Scenario: Add a file that is not part of the shape

- **WHEN** a key-value driver folder contains a file with another name
- **THEN** `bun run check:architecture` fails naming the folder, the file and the allowed names
