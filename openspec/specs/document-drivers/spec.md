# document-drivers Specification

## Purpose

Define how a document database plugs into Tinfra, beside the relational and key-value families: a port every driver implements, the commands of the typed client, optional schemas per collection, and the MongoDB resource that uses them.

## Requirements

### Requirement: Implement a document driver as a port

A document technology SHALL be supplied as a driver whose `connect(outputs, { database, signal })` returns a connection with `find`, `count` and `insert`, which closes once however often it is disposed. A connection failure SHALL NOT include the URL or credentials. A conformance suite, `runDocumentDriverConformance`, SHALL check the port for any driver.

#### Scenario: Run the suite against a real server

- **WHEN** the MongoDB driver's conformance test starts a MongoDB container with a root user
- **THEN** the driver passes the same suite as the in-memory driver of the tests

### Requirement: Offer a typed document client on owned resources only

A resource Tinfra starts that holds documents SHALL offer `documents`, and `bind(name, resource, { documents: { database, collections? } })` SHALL give the test `client` with `get(collection, filter)`, `find(collection, filter?)`, `count(collection, filter?)` and `insert(collection, document)`. It SHALL offer no update, delete, aggregation or operator, and no client for a resource Tinfra does not start.

#### Scenario: Bind a client to a borrowed database

- **WHEN** a caller asks for a document client of an `external()` resource
- **THEN** the environment reports that the resource offers no document client

#### Scenario: Insert and read back

- **WHEN** a test inserts a document without `_id`
- **THEN** it gets the stored document with a string `_id`, and `find` with that string returns it

### Requirement: Check every argument before the driver

A collection SHALL be a non-empty string without `$` or NUL and not starting with `system.`. A filter SHALL be an object of top-level fields whose values are strings, numbers, booleans or null; a key that starts with `$` or contains `.` SHALL be refused, so a value never becomes a query operator. A document SHALL be an object with no top-level field starting with `$`.

#### Scenario: A filter that smuggles an operator

- **WHEN** a test passes `{ $where: '…' }` or `{ n: { $gt: 1 } }` as a filter
- **THEN** the call is refused before the driver is called

### Requirement: Type and validate collections by Standard Schema

When `collections` lists a Standard Schema for a collection, inserts SHALL be validated by it and what is stored and read SHALL be typed by its output; a failure SHALL name the collection and the fields. A collection without a schema SHALL be read and written as a plain document.

#### Scenario: A document that does not match

- **WHEN** a test inserts a document the schema rejects, or reads a stored one it rejects
- **THEN** the call fails naming the collection and the field issues

### Requirement: Start MongoDB ready for use

`mongo({ username, password })` SHALL start `mongo:7` (overridable) and be ready only when the final server answers `ping`, not the temporary server of the first start, as `username` and `password` are given together or not at all. Its outputs SHALL be `url` (credentials URL-encoded, with `authSource=admin` when there are any), `host`, `port` and `address`.

#### Scenario: Credentials

- **WHEN** a resource is started with a root user whose name or password has reserved URL characters
- **THEN** the container creates that user, the probe authenticates with it and `url` encodes both

#### Scenario: Half a login

- **WHEN** only one of `username` and `password` is given
- **THEN** creating the resource fails saying they go together
