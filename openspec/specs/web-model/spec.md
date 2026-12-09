# web-model Specification

## Purpose

Describe the portable web model and reproducible, reviewed generated bindings. ADR 0014 is a draft; LUQU-SPECIFICATION §§6.3–6.4 and 8.4 remain authoritative.

## Requirements

### Requirement: Represent web facts and their authority

The portable web contract SHALL represent routes, pages, semantic element locators and their provenance independently of any browser or framework. It SHALL distinguish explicit authoritative definitions from static evidence and live observations, and report conflicting or opaque facts without silently making observations into expected behavior.

#### Scenario: Conflicting route facts

- **WHEN** a declared route conflicts with an observed or discovered route
- **THEN** the result identifies both facts and their provenance and reports the conflict instead of silently choosing a replacement

#### Scenario: Dynamic content cannot be identified

- **WHEN** a stable semantic locator cannot be established
- **THEN** the result marks the fact opaque with a diagnostic rather than inventing a locator

### Requirement: Generate a reviewable typed web model

Generation SHALL produce deterministic typed web artifacts from the approved portable model and options, with stable identifiers and diagnostics for collisions. Identical inputs and tool versions SHALL produce identical bytes without timestamps, absolute machine paths or secrets. Generation SHALL use existing owned-artifact protections and SHALL NOT overwrite handwritten or modified owned files.

#### Scenario: A model element is removed

- **WHEN** a reviewed model is regenerated after an element is removed
- **THEN** a consumer referencing that element fails type checking rather than resolving an unrelated element

#### Scenario: An output is edited by a developer

- **WHEN** a generated output no longer matches the ownership manifest
- **THEN** a write refuses to replace it and identifies the conflict

### Requirement: Check web model drift without mutation

`luqu generate --check` SHALL report missing, changed or stale owned web artifacts without modifying or deleting generated artifacts, manifests or developer-owned project files, accepting observations or starting a service. The existing configuration loader MAY create and remove transient files to load configuration. A live observation SHALL require an explicit operation and an explicitly supplied running target or separately authorized session; a static check SHALL NOT silently perform it.

#### Scenario: Model has changed

- **WHEN** an input change would alter the generated model
- **THEN** check mode reports drift and leaves all artifacts and application configuration unchanged

#### Scenario: Live evidence is absent

- **WHEN** checking a model whose selected inputs require live observation but no authorized observation is supplied
- **THEN** the check reports the missing input rather than starting an application, using stale live cache or claiming success

### Requirement: Bind reviewed web models to typed client operations

The client integration SHALL derive its page and element identifiers from the generated reviewed web model. It SHALL expose typed operations without requiring generated-file imports in test files, and SHALL NOT promote discovery or observation into authoritative selectors. Generation and checking SHALL work in a clean project before any generated artifacts exist and SHALL NOT start the application.

#### Scenario: A page or element is removed

- **WHEN** the model is regenerated after a declared page or element is removed
- **THEN** a test referring to its previous identifier fails type checking

#### Scenario: Bootstrap without generated files

- **WHEN** a clean consumer generates the web model for the first time
- **THEN** configuration loading and generation succeed without importing an absent generated artifact or starting the application

#### Scenario: Unknown element

- **WHEN** a test passes an identifier not declared for the selected page
- **THEN** the test fails type checking instead of resolving an arbitrary selector
