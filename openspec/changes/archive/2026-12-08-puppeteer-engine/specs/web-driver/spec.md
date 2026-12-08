# Web driver specification delta

## ADDED Requirements

### Requirement: Provide a second engine for the shared browser port

The system SHALL provide a Puppeteer driver value implementing the same `WebDriver` contract as the Playwright driver. The built-in drivers SHALL expose their native pages as `unknown`, so that their optional peers remain independently installable without unsafe type assertions. The optional peer SHALL load only on launch; import, creation and launch SHALL NOT download browsers.

#### Scenario: Both engines serve the same consumer

- **WHEN** a caller supplies either driver to the same portable browser workflow
- **THEN** the workflow uses the same port for navigation, locators, observations and disposal without engine-specific code

#### Scenario: An unsupported browser is requested

- **WHEN** a caller requests a browser the selected driver cannot launch
- **THEN** the driver rejects the request rather than silently selecting another browser

#### Scenario: Puppeteer is asked for an unsupported browser

- **WHEN** a caller requests Firefox or WebKit from the Puppeteer driver
- **THEN** it rejects the request explicitly; the initial Puppeteer driver supports Chromium

#### Scenario: Puppeteer prerequisites are absent

- **WHEN** the Puppeteer peer or required browser is absent
- **THEN** launch fails with a relevant installation instruction and does not download the browser

### Requirement: Validate equivalent behavior across engines

The system SHALL run the same applicable driver conformance checks and real-page fixture for both engines. Semantic locators SHALL use computed accessible roles and names. Both drivers SHALL preserve isolation, event correlation, redaction and cancellation cleanup. Body capture SHALL follow the existing bounded-capability contract.

#### Scenario: Accessible matching differs between engines

- **WHEN** browser libraries calculate accessible names or resolve locators differently
- **THEN** matching results MAY differ across engines or browsers

#### Scenario: A semantic locator uses an implicit role

- **WHEN** the same fixture exposes an element with an implicit role and a computed accessible name
- **THEN** both engines resolve the portable role-and-name locator to that element

#### Scenario: A driver violates the shared contract

- **WHEN** either driver fails an applicable conformance check
- **THEN** the shared suite reports the failing rule and does not silently skip it

#### Scenario: Body capture is unavailable

- **WHEN** a caller requests bounded capture in a direction the selected engine cannot guarantee
- **THEN** the system rejects the request explicitly without presenting an incomplete capture as a valid prefix
