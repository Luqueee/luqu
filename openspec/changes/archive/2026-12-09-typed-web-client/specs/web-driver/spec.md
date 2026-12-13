# Specification Delta

## ADDED Requirements

### Requirement: Inject a typed web client into tests

The proposed web integration SHALL provide a test-scoped, typed client through the Tinfra test context, without requiring test authors to import generated files. The client SHALL use the existing browser driver port, work with both Playwright and Puppeteer, and preserve per-test page isolation and disposal on success, failure and cancellation. The application service SHALL retain its configured lifecycle and fixed-port behavior.

#### Scenario: Exercise a declared page

- **WHEN** a test receives the web client and opens a declared page, fills and clicks declared elements, and reads another declared element
- **THEN** the operations use that page's generated semantic locators through the selected browser driver

#### Scenario: Independent tests

- **WHEN** two tests use the same application binding
- **THEN** their browser pages and contexts are isolated and released with their respective tests

#### Scenario: Page action fails

- **WHEN** navigation or an element action fails
- **THEN** the failure is reported and the test-scoped browser resources are released
