## ADDED Requirements

### Requirement: Support technologies whose insert cannot return the row

A specification MAY provide `insert`, which stores one row and returns it as stored, for a technology whose `INSERT` has no `RETURNING`. Tinfra SHALL use it instead of the statement it builds from the dialect, SHALL map a broken integrity rule in it to a `ConstraintViolation` exactly as for any other statement, and SHALL keep checking the row it returns against the generated schema.

#### Scenario: Insert into a table without RETURNING

- **WHEN** a test inserts a row through a technology that provides `insert` and omits an auto-generated key
- **THEN** the call returns the stored row with that key set, and no `RETURNING` statement was built

#### Scenario: Violate a rule inside a custom insert

- **WHEN** the custom insert of a technology fails with a native integrity error
- **THEN** the call fails with a `ConstraintViolation` of the matching kind and stores nothing

### Requirement: Isolate databases on technologies without a native template copy

A technology without a way to create a database from a template SHALL implement `copy` by re-creating the objects of the source (tables with their keys, foreign keys and defaults) and copying their rows, and the core lifecycle SHALL guarantee the same naming, cleanup and ownership as for any other technology. Objects that cannot be copied SHALL be named in the documentation of that technology.

#### Scenario: Copy a schema with foreign keys

- **WHEN** a migrated template holds tables linked by a foreign key and a test forks it
- **THEN** the copy holds the same tables and rows, still enforces the foreign key, and the other forks and the template are unaffected

#### Scenario: Release removes only what Tinfra created

- **WHEN** the session is released
- **THEN** every database with the session prefix is dropped and databases without it are untouched
