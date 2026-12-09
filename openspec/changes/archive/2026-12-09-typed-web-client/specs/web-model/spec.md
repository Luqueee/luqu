# Specification Delta

## ADDED Requirements

### Requirement: Bind reviewed web models to typed client operations

The proposed client integration SHALL derive its page and element identifiers from the generated reviewed web model. It SHALL expose typed operations without requiring generated-file imports in test files, and SHALL NOT promote discovery or observation into authoritative selectors. Generation and checking SHALL work in a clean project before any generated artifacts exist and SHALL NOT start the application.

#### Scenario: A page or element is removed

- **WHEN** the model is regenerated after a declared page or element is removed
- **THEN** a test referring to its previous identifier fails type checking

#### Scenario: Bootstrap without generated files

- **WHEN** a clean consumer generates the web model for the first time
- **THEN** configuration loading and generation succeed without importing an absent generated artifact or starting the application

#### Scenario: Unknown element

- **WHEN** a test passes an identifier not declared for the selected page
- **THEN** the test fails type checking instead of resolving an arbitrary selector
