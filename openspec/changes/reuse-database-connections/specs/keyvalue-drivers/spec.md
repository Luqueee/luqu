## ADDED Requirements

### Requirement: Open one connection per logical database

The client's `database(n)` SHALL return the same client for every call with the same number while that client is open, concurrent calls included, so N calls hold one connection. A failed call SHALL NOT be kept. Disposing a client SHALL close the clients it derived, and disposing a derived client SHALL close its connection and make the next `database(n)` open a new one.

#### Scenario: Repeated calls share a connection

- **WHEN** a caller asks for database 1 three times, even concurrently
- **THEN** the same client is returned and the driver opened one connection for it

#### Scenario: Everything closes with the client

- **WHEN** the client is disposed after using databases 1 and 2
- **THEN** every connection it opened is closed

#### Scenario: A disposed database client is replaced

- **WHEN** the caller disposes the client of database 1 and asks for database 1 again
- **THEN** a new connection is opened and works
