# Specification Delta

## Purpose

Describe how the `luqu` command reports what it does: readable messages for the developer, plain text where a person is not watching. This capability is proposed; none of it is implemented yet.

## ADDED Requirements

### Requirement: One readable report for every command

The `luqu` command SHALL write its own messages through one logger with the levels start, success, info, warn and error, each with its own icon or label and color on a terminal, and without a timestamp. Messages of `luqu test`, `generate`, `introspect` and `compose` SHALL use it. Output of the test runner, of the migration command and of the user's code SHALL NOT change. This describes a proposed change, not implemented behavior.

#### Scenario: Starting and finishing resources

- **WHEN** `luqu test` acquires and releases resources
- **THEN** it reports that it is starting the named resources and that they are ready, before the runner prints anything

#### Scenario: A generated file

- **WHEN** `luqu introspect db` writes a schema
- **THEN** it reports it as a success with the path

### Requirement: Plain text without a terminal

When standard output is not a terminal, or `NO_COLOR` is set, the logger SHALL write plain text without color codes or icons that need a terminal. The stream of each level SHALL stay as it is today: success and info on standard output, warn and error on standard error. Exit codes SHALL NOT change.

#### Scenario: Continuous integration

- **WHEN** `luqu test` runs with output piped to a file
- **THEN** the file contains plain lines without escape codes, and the exit code is that of the tests

### Requirement: Errors show the message, not the stack

A command that fails SHALL print the error message as an error and exit as before. With `--verbose` it SHALL also print the stack and the cause chain. `--verbose` SHALL be accepted by every command.

#### Scenario: A failing command

- **WHEN** `luqu introspect missing` fails
- **THEN** only the message is printed as an error

#### Scenario: Verbose

- **WHEN** the same command runs with `--verbose`
- **THEN** the stack and causes are printed as well

### Requirement: Kept databases are a warning

The list of databases that `keep: 'on-failure'` left in place SHALL be written as a warning, one URL per line, followed by the prompt that waits for Enter, with the same behavior as before when there is no terminal.

#### Scenario: Databases were kept

- **WHEN** `luqu test` finishes with kept databases
- **THEN** it warns with the list and, on a terminal, waits for Enter
