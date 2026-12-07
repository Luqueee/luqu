## MODIFIED Requirements

### Requirement: Limit database introspection and query behavior

Introspection SHALL read catalog schema information including columns, nullability, whether the database fills a column when it is omitted or always computes it, and ordered primary keys, through the driver of the resource. Schema-aware helpers SHALL expose `get`, `find` and `count` rather than claiming arbitrary ORM support. This describes an explicitly proposed change to implemented behavior.

#### Scenario: Read a PostgreSQL schema

- **WHEN** introspection reads the catalog of a supported database
- **THEN** it returns tables with typed columns, nullability, default and generated markers, and primary keys in their catalog order

#### Scenario: Cancel a schema read

- **WHEN** introspection is cancelled while the connection is opening
- **THEN** the driver releases its connection and introspection reports cancellation

## ADDED Requirements

### Requirement: Insert fixture rows

Schema-aware clients SHALL offer `insert(table, values)`, which stores one row and returns it as the database stored it, including values the database generated. Columns that the database fills when omitted or that are nullable SHALL be optional in the type; every other column SHALL be required; always-generated columns SHALL be rejected. The client SHALL offer no update or delete. This is an explicitly proposed change.

#### Scenario: Omit a generated identifier

- **WHEN** a test inserts a row without a column the database fills by default
- **THEN** the call returns the stored row with that column set, and the statement used parameters for every value

#### Scenario: Require a column without a default

- **WHEN** a test omits a non-null column that has no default
- **THEN** the call fails to type-check, and at runtime the database rejects the row and the error keeps its cause

#### Scenario: Insert with no values

- **WHEN** every column of the table is optional and the test passes no values
- **THEN** the row is inserted using the database defaults and returned

#### Scenario: Respect database constraints

- **WHEN** an insert violates a foreign key
- **THEN** the call rejects with the database error and stores nothing
