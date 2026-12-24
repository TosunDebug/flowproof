# Scope and unsupported behavior

This document describes the 0.3.0 contract and the retained verification boundaries. Use each version's [release evidence](https://github.com/TosunDebug/flowproof/releases) for its executed checks; an older version's successful checks do not validate a later version.

## The oracle belongs to the test author

FlowProof collects evidence for explicit manifest obligations. It cannot decide what your application ought to do, whether an assertion expresses the right business rule, or whether every important behavior has been specified.

A completed real Playwright expectation is required for a check. This rejects an empty callback. An irrelevant expectation can still be a poor oracle: the author must assert the actual UI, API result, persistence, permission, or other intended outcome. HTTP success, a toast, or a click does not by itself prove the entire operation.

The manifest describes contract coverage. It does not measure all application behavior, all reachable controls, source-code coverage, or overall application correctness. Undefined requirements remain gaps.

## Unsupported behavior

| Capability | Boundary |
|---|---|
| Automatic test generation or business-rule discovery | No agent, model, crawler, or autonomous oracle is included. |
| Exhaustive button/form discovery | No exhaustive interaction coverage claim; hidden and dynamic controls require authored tests. |
| Playwright sharding and blob-report merge | Unsupported; a sharded run must fail the evidence gate. Use one complete dedicated suite. |
| Partial project coverage | Every applicable scenario is required in every recorded Playwright project. Optional `--expect-projects` requires an independently authored exact project set; it does not add per-project scenario applicability. |
| Combining obligations across tests, retries, repeats, or projects | Unsupported. A complete passing attempt must satisfy its own full contract. |
| Retrying assertion containers | Nested transient failures from expect.toPass, expect.poll, or custom retry helpers are not interpreted as eventually successful evidence. The reporter conservatively rejects failed nested expectations. |
| Node assert or custom assertions alone inside a check | Unsupported as verification evidence. Use a real Playwright expect assertion. |
| Custom reporter event injection | Evidence is not a trust boundary against a malicious test author or forged execution data. |
| Offline report freshness or origin verification | Optional expected-manifest and expected-commit comparisons check declared identities, not actual provenance or freshness. A same-commit stale or forged report can still match. CI must check fresh output from the same current job. |
| Mixed ordinary tests and FlowProof tests | Use a dedicated suite. Unmapped tests cause the strict evidence gate to fail. |
| Tests marked as expected failures | They do not verify a successful flow, even if Playwright considers the expected failure acceptable. |
| Direct database access | No database connector or privileged read adapter is included. A future adapter requires an explicit test-only contract. |
| Automatic network/body capture | No request/response body, cookie, token, or full header capture is provided. Assert the response explicitly in your test. |
| Automatic screenshots, video, DOM snapshots, or traces | These are not collected by FlowProof. Playwright's separately configured artifacts have their own privacy risks. |
| Remote evidence storage or team dashboard | Reports are local JSON/HTML files. |
| Cypress, Selenium, or other runner adapters | Initial integration targets Playwright Test. |
| CommonJS require entry points | The package exposes ESM import entry points. The generated demo has its own ESM package boundary inside a CommonJS/no-type parent; it does not add a require API. |
| General security certification or vulnerability scanning | Flow evidence does not certify security or discover every access-control defect. |
| Performance benchmarking or production monitoring | The package does not measure real-user performance or monitor production. |
| Native mobile app testing | A browser flow helper does not provide a native app automation driver. |

## Initialization and terminal diagnostics

`init --demo [new-directory]` creates a new synthetic demo directory. Existing targets, including empty directories, files and links, are refused; no force/overwrite or existing-config merge is supported. The parent directory must already exist. The parent project's package settings, config, source and lockfile are not modified.

Initialization is offline file creation. It does not install packages, download browsers, run tests, discover flows, or accept an external application URL. The generated dedicated Chromium suite uses a packaged loopback fixture; a demo PASS is not a verdict on the consumer's real application or database durability. Dependencies and the browser must be installed separately. Test/report paths belong to the generated demo directory, and its web server refuses an occupied port.

`check <report.json> --explain` presents bounded details from the validated, recomputed result. It retains the existing 0/1/2 exit semantics and reports omitted details explicitly. Fixed issue codes and declared identifiers are diagnostic evidence, not an automatic fix or a stronger freshness/origin guarantee. Arbitrary error text, titles and request data are not added to the terminal output.

`check --json` emits a deterministic summary of the recomputed gate and requested expectation outcomes. It is a distinct CLI output contract (`kind: "flowproof-check"`, `schemaVersion: 1`), not a report envelope or full scenario export. Exit codes remain 0/1/2. Invalid input emits a fixed input-error object with no partial result or raw path/error text. The default output omits declared identifiers; opt-in `--explain` embeds the existing bounded diagnostic text with escaped identifiers. Keep identifiers free of secrets. JSON does not add provenance, freshness, browser identity or business-rule guarantees. The composite Action retains its existing human log format.

The optional `--expect-manifest`, `--expect-commit` and `--expect-projects` options compare an independently supplied validated JSON contract, a full 40/64-hex declared revision and an exact project-name set. Project ordering is ignored; names remain case-sensitive, with spaces, Unicode and the unnamed default preserved. An empty or duplicate list is invalid. These options do not authenticate evidence, prove its age or browser identity, or override failed evidence. Missing/unexpected projects or a missing/mismatched revision fail the gate; invalid expectations are input errors. Expected files must not be derived from the report being checked. The composite Action exposes the same opt-in inputs.

`render` rejects the same source/output file and aliases, preserving the JSON input with exit 2. A different existing HTML destination may still be replaced.

## Conservative outcomes

A verified scenario requires all required steps and assertions to finish successfully within the same complete test attempt. The attempt must actually pass, be expected to pass, and have no recorded errors.

Missing assertions, unknown IDs, skipped/interrupted/timed-out tests, reporter errors, and incomplete work cannot produce a passing gate. A later teardown or afterEach failure invalidates an earlier apparently successful flow.

Flaky tests fail the gate by default. Explicitly setting failOnFlaky to false may allow a complete latest passing attempt; the report retains its flaky flag. This option does not merge assertions from earlier attempts.

A notApplicable reason is an authored exception. It must be meaningful, and that scenario must have no required assertions or steps. Empty or entirely inapplicable manifests are rejected.

## Privacy boundary

The manifest is deliberately supplied by the test author and appears in the report. Keep names and identifiers synthetic and free of secrets. FlowProof's minimal evidence design does not make separately enabled Playwright artifacts safe for public distribution.

Inspect any report before uploading it to CI artifacts, a public issue, or a website. Do not point the synthetic example at a production system or use real customer data.

## Runtime and browser claims

Playwright 1.66.1 remains the integration target. The engine range is Node >=22.14.0 <27; the recorded release matrix uses Node 22/24/26. This range does not claim every Node version or operating system was tested. Historical v0.1.0 and v0.2.0 validation and later [version-specific evidence](https://github.com/TosunDebug/flowproof/releases) are separate. Browser, package and registry checks must identify the environments where they actually ran, with unrun checks marked NOT_RUN.
