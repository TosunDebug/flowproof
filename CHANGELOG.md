# Changelog

Changes follow semantic versioning. The first release is still being prepared.

## Unreleased

### Initial scope

- Versioned manifests with explicit flow, scenario, required-step, and required-assertion IDs.
- A Playwright Test fixture for named interactions and checks containing real Playwright expectations.
- Conservative same-attempt evidence evaluation across tests, retries, repeats, workers, and projects.
- JSON and escaped local HTML reports.
- A CLI that validates manifests and recomputes report outcomes.
- A synthetic CRUD example and failure-oriented acceptance tests.
- A local-report GitHub Action wrapper.

### Boundaries

- Sharding and blob-report merging are unsupported.
- Flaky outcomes fail by default.
- Unmapped tests in a dedicated FlowProof suite fail the gate.
- Transient nested expectation failures inside retrying assertion containers are not supported as successful evidence.
- Application semantics remain the test author's responsibility.

### Release validation

The implemented scope, executed checks, runtime/browser matrix, packed-consumer installation, registry installation, public release, and CI result must be confirmed before assigning a released version to this entry. This section is a preparation record, not a claim that a package or release is already available.
