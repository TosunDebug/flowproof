# Scope and unsupported behavior

This document describes the initial release contract. Release preparation is in progress; support claims must be backed by the release's recorded test results.

## The oracle belongs to the test author

FlowProof collects evidence for explicit manifest obligations. It cannot decide what your application ought to do, whether an assertion expresses the right business rule, or whether every important behavior has been specified.

A completed real Playwright expectation is required for a check. This rejects an empty callback. An irrelevant expectation can still be a poor oracle: the author must assert the actual UI, API result, persistence, permission, or other intended outcome. HTTP success, a toast, or a click does not by itself prove the entire operation.

The manifest describes contract coverage. It does not measure all application behavior, all reachable controls, source-code coverage, or overall application correctness. Undefined requirements remain gaps.

## Unsupported in the initial version

| Capability | Boundary |
|---|---|
| Automatic test generation or business-rule discovery | No agent, model, crawler, or autonomous oracle is included. |
| Exhaustive button/form discovery | No exhaustive interaction coverage claim; hidden and dynamic controls require authored tests. |
| Playwright sharding and blob-report merge | Unsupported; a sharded run must fail the evidence gate. Use one complete dedicated suite. |
| Partial project coverage | Every applicable scenario is required in every configured Playwright project. Per-project scenario applicability is not implemented. |
| Combining obligations across tests, retries, repeats, or projects | Unsupported. A complete passing attempt must satisfy its own full contract. |
| Retrying assertion containers | Nested transient failures from expect.toPass, expect.poll, or custom retry helpers are not interpreted as eventually successful evidence. The reporter conservatively rejects failed nested expectations. |
| Node assert or custom assertions alone inside a check | Unsupported as verification evidence. Use a real Playwright expect assertion. |
| Custom reporter event injection | Evidence is not a trust boundary against a malicious test author or forged execution data. |
| Offline report freshness or origin verification | The CLI cannot prove that evidence belongs to the current commit/run or came from a trusted runner. CI must check a fresh output produced by the same current job. |
| Mixed ordinary tests and FlowProof tests | Use a dedicated suite. Unmapped tests cause the strict evidence gate to fail. |
| Tests marked as expected failures | They do not verify a successful flow, even if Playwright considers the expected failure acceptable. |
| Direct database access | No database connector or privileged read adapter is included. A future adapter requires an explicit test-only contract. |
| Automatic network/body capture | No request/response body, cookie, token, or full header capture is provided. Assert the response explicitly in your test. |
| Automatic screenshots, video, DOM snapshots, or traces | These are not collected by FlowProof. Playwright's separately configured artifacts have their own privacy risks. |
| Remote evidence storage or team dashboard | Reports are local JSON/HTML files. |
| Cypress, Selenium, or other runner adapters | Initial integration targets Playwright Test. |
| CommonJS require entry points | The initial package exposes ESM import entry points. Use the documented ESM consumer setup. |
| General security certification or vulnerability scanning | Flow evidence does not certify security or discover every access-control defect. |
| Performance benchmarking or production monitoring | The package does not measure real-user performance or monitor production. |
| Native mobile app testing | A browser flow helper does not provide a native app automation driver. |

## Conservative outcomes

A verified scenario requires all required steps and assertions to finish successfully within the same complete test attempt. The attempt must actually pass, be expected to pass, and have no recorded errors.

Missing assertions, unknown IDs, skipped/interrupted/timed-out tests, reporter errors, and incomplete work cannot produce a passing gate. A later teardown or afterEach failure invalidates an earlier apparently successful flow.

Flaky tests fail the gate by default. Explicitly setting failOnFlaky to false may allow a complete latest passing attempt; the report retains its flaky flag. This option does not merge assertions from earlier attempts.

A notApplicable reason is an authored exception. It must be meaningful, and that scenario must have no required assertions or steps. Empty or entirely inapplicable manifests are rejected.

## Privacy boundary

The manifest is deliberately supplied by the test author and appears in the report. Keep names and identifiers synthetic and free of secrets. FlowProof's minimal evidence design does not make separately enabled Playwright artifacts safe for public distribution.

Inspect any report before uploading it to CI artifacts, a public issue, or a website. Do not point the synthetic example at a production system or use real customer data.

## Runtime and browser claims

Playwright 1.66.1 is the initial integration target. Node 22, 24, and 26 are candidate runtime lines; their appearance in a planned matrix is not proof of compatibility. At the time these documents were prepared, Node 24 was the available local runtime. Supported browser/platform combinations must be listed from actual release validation, with unrun checks marked NOT_RUN.
