# Specification Delta

## ADDED Requirements

### Requirement: Publish a fresh artifact set without replacing an existing destination

This requirement describes a proposed future change. For a fresh output directory, Tinfra SHALL prepare the complete artifact set and ownership manifest before making the final path visible. Publication SHALL NOT replace a destination created by another actor. If no-replace publication is unavailable, Tinfra SHALL fail closed with an actionable diagnostic. Existing path-containment and symbolic-link protections remain in force.

#### Scenario: Another actor creates the destination before publication

- **WHEN** another actor creates the final output path after preparation begins but before publication
- **THEN** publication fails without replacing or deleting that path or its contents

#### Scenario: The filesystem cannot publish without replacement

- **WHEN** the required no-replace operation is unsupported by the destination filesystem
- **THEN** Tinfra reports that publication is unsupported and leaves any existing destination unchanged

#### Scenario: An explicit fresh-publication caller encounters an existing directory

- **WHEN** a caller uses `writeNewArtifacts` and the final path exists or appears during publication
- **THEN** the operation fails without writing into or replacing that path, including when it is an empty directory

### Requirement: Recover interrupted fresh artifact publication without adopting files

This requirement describes a proposed future change. For an initially absent destination, process termination or write failure before publication SHALL leave the final path absent or containing a complete published set. A subsequent attempt SHALL be able to publish if that path remains absent. Tinfra SHALL preserve ambiguous temporary state; matching names or contents alone SHALL NOT establish ownership. This requirement concerns process interruption, not power-loss durability.

#### Scenario: A process stops while preparing a fresh set

- **WHEN** generation is interrupted before the prepared set is published and no other actor creates the final destination
- **THEN** a subsequent attempt can publish the complete set without deleting or adopting an unowned destination

#### Scenario: An existing directory is supplied to the artifact manager

- **WHEN** a caller supplies a directory that already exists, including an empty directory
- **THEN** the artifact manager retains its existing ownership and write behavior and does not claim that fresh-publication guarantees apply

#### Scenario: A partial saved-observation destination predates this protocol

- **WHEN** the saved-observation restoration finds an existing incomplete destination without verifiable ownership
- **THEN** restoration preserves it and reports a conflict rather than treating it as its own interrupted publication

### Requirement: Keep existing-output update guarantees explicit

This requirement describes a proposed future change. The fresh-publication protocol SHALL NOT be represented as transaction-wide atomicity for updates or removals within existing artifact sets. Any stronger concurrent-update guarantee SHALL require a separately specified and verified mechanism; repeated hash checks and locks observed only by cooperating processes SHALL NOT be described as protection against arbitrary concurrent writers. Existing drift checks remain non-mutating.

#### Scenario: An existing artifact set is updated

- **WHEN** generation updates a previously owned output directory
- **THEN** Tinfra applies the existing ownership and drift protections without claiming that the whole update is an atomic transaction
