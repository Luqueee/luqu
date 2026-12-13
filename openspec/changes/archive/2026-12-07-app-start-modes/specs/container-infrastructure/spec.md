# Specification Delta

## Purpose

Let a container resource run an image that the project builds from its own Dockerfile.

## ADDED Requirements

### Requirement: Build an image from a Dockerfile

A container resource SHALL accept `build: { context, dockerfile?, target?, args? }` instead of `image`; it SHALL declare exactly one of the two. Each Docker engine SHALL build the image before the first run of the session, honor the context's `.dockerignore`, and run the container from the image it built. The same options SHALL give the same image reference, so Docker's layer cache applies across sessions. A failed build SHALL fail the resource with the build output's last lines.

#### Scenario: Run a project image

- **WHEN** a resource declares `build: { context: '.' }` and the Dockerfile builds
- **THEN** a container from that image runs with the declared port, readiness and environment, as with `image`

#### Scenario: The build fails

- **WHEN** the Dockerfile has an error
- **THEN** the resource fails, the message includes the end of the build output and no container is started

#### Scenario: A second session

- **WHEN** a second session builds the same options and nothing changed
- **THEN** the build reuses Docker's cache and finishes without rebuilding layers

### Requirement: A container resource can carry a typed client

A container resource that exposes a `url` output SHALL accept `source`, `openapi` and `contract` in its binding as a service does, so `tinfra generate` discovers its contract and a test receives a typed `client`.

#### Scenario: Contract on a container

- **WHEN** a container resource exposes `url` and is bound with a contract
- **THEN** a test that needs it receives `{ url, client }` with the client typed by the contract

### Requirement: Report progress while resources start

A session SHALL accept a progress callback, and a provider SHALL be able to report what it is doing with lines of text, some marked as output of a step. A container resource built from a Dockerfile SHALL report that the build starts, each line the builder prints, and when it finishes with its duration; the three Docker engines SHALL deliver the builder's lines as they arrive. The `tinfra test` command SHALL print the steps and print the builder's lines only with `--verbose`.

#### Scenario: A build in a session

- **WHEN** a session starts a container resource that builds an image
- **THEN** the callback receives a step "Building …", the builder's lines marked as details, and a step "Built … in N s"

#### Scenario: Without a callback

- **WHEN** a session has no progress callback
- **THEN** resources start as before and nothing is printed
