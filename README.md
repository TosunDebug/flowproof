# FlowProof by TosunDebug

**[Quick start](#quick-start-an-isolated-synthetic-demo)** · [npm package](https://www.npmjs.com/package/@tosundebug/flowproof) · [Türkçe](docs/README.tr.md)

[![CI](https://github.com/TosunDebug/flowproof/actions/workflows/ci.yml/badge.svg)](https://github.com/TosunDebug/flowproof/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![npm](https://img.shields.io/npm/v/%40tosundebug%2Fflowproof)](https://www.npmjs.com/package/@tosundebug/flowproof)

**Catch the ‘Saved successfully’ message that hides lost data.**

When a customer saves a record and discovers later that it disappeared, they lose trust in the application. FlowProof helps teams catch that failure before release by requiring the checks they declare for a Playwright user flow, including verification of the saved value after a reload. If a required check is missing or fails, that flow cannot be verified.

Fail the run when a save looks successful but the data is gone after a reload. [Run it from this checkout](#try-the-synthetic-demo-from-this-checkout) (output shortened):

```text
# The demo app shows its success message but loses the record. From a clone of this repository:
$ npm run demo:broken
  ...
    Error: expect(locator).toHaveText(expected) failed
    Locator:  getByTestId('saved-name')
    Expected: "Sample task"
    Received: "(none)"
  ...
FlowProof: 0/1 declared scenario(s) verified; gate failed.
  ...
Expected failure confirmed: success toast did not hide lost persistence. This verification wrapper exits 0.
```

Contract evidence for Playwright user flows.

FlowProof checks whether a test-defined operation completed all of its required steps and assertions in one Playwright test attempt. A save flow can require a successful API status, a successful business result, visible UI feedback, and the saved value after a reload.

[Türkçe rehber](docs/README.tr.md) · [Scope and limitations](docs/NOT_SUPPORTED.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

## What a passing result means

You define the contract. FlowProof requires actual Playwright expectations for named checks, records the resulting evidence, and evaluates completeness against that contract.

A verified result requires every required step and assertion in the same complete passing attempt. Earlier attempts, other tests, repeated runs, and other browser projects cannot supply missing obligations. A test marked as an expected failure cannot verify the flow. Later fixture teardown or afterEach errors still invalidate the result.

An empty check callback fails. The meaning of an assertion remains your responsibility: FlowProof cannot decide whether your test expresses the correct business rule or whether your manifest covers every important operation. See [NOT_SUPPORTED](docs/NOT_SUPPORTED.md).

## Quick start: an isolated synthetic demo

Install 0.6.0 from npm in a consumer project (an existing directory; `npm init -y` keeps the fields of an existing `package.json`).

```sh
cd your-project
npm init -y
npm install --save-dev @tosundebug/flowproof@0.6.0 @playwright/test@1.66.1
```

Then, in the same consumer directory:

```sh
npm exec --no -- flowproof-contracts init --demo
npm exec --no -- playwright install chromium
npm --prefix flowproof-demo test
```

After that test command succeeds, you can inspect the same report again from the consumer root. In CI, retain the test command's result and read the report from that same run:

```sh
npm exec --no -- flowproof-contracts check flowproof-demo/flowproof-report/report.json --explain
```

`init --demo [new-directory]` creates `flowproof-demo` by default. The target must not exist, and its parent directory must already exist. An existing file, empty directory, or link is refused; there is no force/overwrite option. Choose another new directory to keep separate demos.

The generated directory has its own private ESM package boundary, manifest, dedicated `playwright.flowproof.config.ts`, `save.flow.ts`, server entry point, README and ignore rules. It does not change the parent project's package settings, Playwright configuration, source files or lockfile. A CommonJS or no-type parent can contain this ESM demo; this does not add a CommonJS `require` API to the library.

Initialization only writes files. It does not install dependencies, download browsers, access a target application, or run a test. Its success message is not a test PASS. The browser-install command above is a separate action you run when needed.

The dedicated Chromium suite starts and stops the packaged loopback server through Playwright. Port 4173 is the default; `FLOWPROOF_DEMO_PORT` can select another port from 1024 to 65535. An occupied port fails instead of reusing an unrelated server. Run `npm --prefix flowproof-demo test` from the consumer root. The generated script uses only its dedicated configuration and checks the report only if Playwright succeeds; ordinary application tests are not included.

The report is `flowproof-demo/flowproof-report/report.json`, with HTML at `flowproof-demo/flowproof-report/index.html`. Playwright artifacts stay under `flowproof-demo/test-results`. The demo checks API status, business result, UI feedback and the value after reload in one attempt. It uses synthetic server-memory data; a demo PASS does not verify your application or database durability.

To author your own contracts, keep the dedicated-suite boundary and use the manual API below. The generated demo is an example, not automatic discovery of your application's rules.

### Build the archive from source instead

With Git, build the 0.6.0 archive from its tag and install it in a consumer project (an existing directory next to the clone).

```sh
git clone --depth 1 --branch v0.6.0 https://github.com/TosunDebug/flowproof.git
cd flowproof
npm ci --ignore-scripts
npm pack
cd ../your-project
npm init -y
npm install --save-dev ../flowproof/tosundebug-flowproof-0.6.0.tgz @playwright/test@1.66.1
```

## Try the synthetic demo from this checkout

```sh
git clone --depth 1 --branch v0.6.0 https://github.com/TosunDebug/flowproof.git
cd flowproof
npm ci
npx --no-install playwright install chromium firefox webkit
npm run build
npm run demo
npm run demo:broken
```

`npm run demo` runs the Playwright demo suite and starts/stops its local web server. It does not leave an application server running.

`npm run demo:broken` deliberately runs a lost-save defect. The inner Playwright run is expected to fail. The outer demonstration script returns success only when it confirms the intended persistence failure and the corresponding failed evidence gate. An outer exit code of zero does not mean the broken application passed.

The demo stores synthetic records in server memory for the browser context. The reload check demonstrates server-backed persistence across a page reload. It does not demonstrate database durability or survival of a server restart.

The single-record demo compares the fresh ID returned by save with the ID and name read after reload, and checks that exactly one matching record is returned. Its synthetic in-memory state does not establish database durability.

To run only the example application in a separate terminal:

```sh
node examples/crud/server.mjs
```

Its default address is `http://127.0.0.1:4173`. Set `FLOWPROOF_DEMO_PORT` to choose another port. Only use synthetic data.

## Install the local package in a clean consumer

From this checkout, create the archive:

```sh
npm run build
npm pack
```

In a new, empty consumer project, replace the archive path below with the exact filename printed by `npm pack`. These TypeScript examples use ESM; the commands create a package.json with `"type": "module"`. Local module imports use `.js` extensions.

```sh
npm init -y
npm pkg set type=module
npm install --save-dev /absolute/path/to/generated-package.tgz @playwright/test@1.66.1
npx --no-install playwright install chromium
```

This validates a local packed artifact. A clean installation from the public registry is a separate release check.

To install from the [npm registry](https://www.npmjs.com/package/@tosundebug/flowproof?activeTab=versions) instead, use `npm install --save-dev @tosundebug/flowproof@0.6.0 @playwright/test@1.66.1`.

Do not use the unscoped npm package as a substitute.

## Define one flow

Create `flow-manifest.ts` at the consumer project root:

```ts
import { validateManifest } from '@tosundebug/flowproof';

export const manifest = validateManifest({
  schemaVersion: 1,
  flows: [
    {
      id: 'record-save',
      page: '/',
      scenarios: [
        {
          id: 'happy',
          requiredSteps: ['open', 'save', 'reload'],
          requiredAssertions: [
            'api-status',
            'api-business',
            'saved',
            'persisted',
          ],
        },
      ],
    },
  ],
});
```

`page` describes the intended page; it does not navigate the browser. Required steps can express preconditions, interactions, and reloads. IDs must start with a letter, contain only letters, digits, underscores or hyphens, and be no longer than 64 characters. Keep identifiers free of personal data and secrets.

Applicable scenarios need at least one required assertion. An explicitly inapplicable scenario uses a nonempty `notApplicable` reason and has no obligations. Empty and entirely inapplicable manifests are rejected.

## Connect Playwright

Create `playwright.config.ts`:

```ts
import { defineConfig } from '@playwright/test';
import { manifest } from './flow-manifest.js';

export default defineConfig({
  testDir: './tests/flows',
  retries: 0,
  reporter: [
    ['list'],
    ['@tosundebug/flowproof/reporter', { manifest }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
  ],
});
```

Use a **dedicated FlowProof suite**. The strict reporter fails on unmapped tests. Every applicable manifest scenario is required in every configured Playwright project; adding a browser project adds the same obligations for that project.

For the synthetic example, start its server from the consumer project in a separate terminal:

```sh
node node_modules/@tosundebug/flowproof/examples/crud/server.mjs
```

Then create `tests/flows/save.spec.ts` in the consumer:

```ts
import { expect } from '@playwright/test';
import { createFlowTest } from '@tosundebug/flowproof/playwright';
import { manifest } from '../../flow-manifest.js';

const test = createFlowTest(manifest);

test('save survives a page reload', async ({ page, flow }) => {
  await flow.run('record-save', 'happy', async (f) => {
    await f.step('open', async () => {
      await page.goto('/');
      await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
      await page.getByLabel('Name', { exact: true }).fill('Sample task');
    });

    const responsePromise = page.waitForResponse((response) =>
      new URL(response.url()).pathname === '/api/records' &&
      response.request().method() === 'POST'
    );

    await f.step('save', async () => {
      await page.getByRole('button', { name: 'Save', exact: true }).click();
    });

    const response = await responsePromise;

    await f.check('api-status', async () => {
      expect(response.status()).toBe(201);
    });

    await f.check('api-business', async () => {
      expect(await response.json()).toMatchObject({
        ok: true,
        name: 'Sample task',
      });
    });

    await f.check('saved', async () => {
      await expect(page.getByRole('status')).toContainText('Saved');
    });

    await f.step('reload', async () => {
      await page.reload();
    });

    await f.check('persisted', async () => {
      await expect(page.getByTestId('saved-name')).toHaveText('Sample task');
    });
  });
});
```

Run the consumer suite:

```sh
npx --no-install playwright test
npx --no-install flowproof-contracts check flowproof-report/report.json
```

The API response is inspected by the test. FlowProof does not automatically record its body.

Always await `flow.run`, `f.step`, and `f.check`. Duplicate or nested sessions, duplicate IDs, use after a session closes, and unfinished fixture work fail validation. Node's `assert` alone is not supported as check evidence.

## Reports and CI

The reporter writes `flowproof-report/report.json` and `flowproof-report/index.html` by default. Configure `outputDir` to change the destination.

The JSON envelope contains `schemaVersion`, `manifest`, `run`, and `result`. The CLI validates the input and recomputes the result from the manifest and run evidence; it does not rely on the stored `result.passed` field.

An offline check does not prove the report's freshness, its actual association with the current commit or run, or its origin. Optional identity checks compare declared values only. In CI, check the report produced by the same current job and use a fresh output directory so an old successful file cannot substitute for a missing run.

| Command | Purpose |
|---|---|
| `flowproof-contracts validate flows.json` | Validate a JSON manifest. |
| `flowproof-contracts check flowproof-report/report.json` | Recompute the evidence gate. |
| `flowproof-contracts check flowproof-report/report.json --explain` | Explain validated issues and unmet obligations in the terminal. |
| `flowproof-contracts check flowproof-report/report.json --json` | Emit a machine-readable recomputed gate summary with unchanged exit codes. |
| `flowproof-contracts render flowproof-report/report.json flowproof.html` | Render a local HTML report. |

The CLI accepts JSON files; a TypeScript manifest module must first be represented as JSON for `validate`.

The `check` command exits with `0` for verified evidence and all requested expectations, `1` for unmet obligations or supplied expectations, and `2` for malformed input or processing errors. Use `npx --no-install flowproof-contracts` in an installed consumer so a missing local binary cannot resolve an unrelated registry package.

Place `--explain` after the report filename. It keeps the same exit codes and uses the recomputed result, showing fixed issue-code explanations, scenario/project identifiers, missing or failed obligations and relevant unmapped test references. Detailed output is bounded and explicitly reports omitted items. Terminal controls in labels are escaped; raw error messages, titles and request data are not added. Explanation does not establish report freshness or make an inadequate oracle correct.

### Machine-readable checks for CI

For bounded structured scenario and obligation statuses, add `--details` (0.6.0+). This includes at most 25 scenarios and 20 assertions and 20 steps per scenario. Omitted counts expose truncation. Identifiers from your contract and project names are included only when requested, so avoid sensitive names and inspect the output before sharing. Raw failure messages are not included. The report contains the full evidence; the check recomputes its result. Neither output establishes freshness or origin.

```sh
npx --no-install flowproof-contracts check flowproof-report/report.json --json --details
```

Use `--json` alone (0.5.0+) when a script only needs the recomputed gate summary:

```sh
npx --no-install flowproof-contracts check flowproof-report/report.json --json
```

The command writes one JSON object followed by a newline to stdout. Exit codes remain `0`, `1`, and `2`; parsing JSON does not replace checking the process status. The normal human output remains the default. The JSON is a check summary, not another report envelope that can be passed back to `check`.

For a single verified scenario with no requested identity checks, the output has this shape:

```json
{
  "schemaVersion": 1,
  "kind": "flowproof-check",
  "status": "passed",
  "exitCode": 0,
  "evidence": {
    "passed": true,
    "summary": {
      "total": 1, "defined": 1, "executed": 1, "verified": 1,
      "failed": 0, "notRun": 0, "notApplicable": 0, "unspecified": 0
    },
    "issues": []
  },
  "expectations": {
    "manifest": "not_requested",
    "commit": "not_requested",
    "projects": "not_requested"
  },
  "explanation": null,
  "error": null,
  "limitations": {
    "freshnessVerified": false,
    "originVerified": false,
    "browserIdentityVerified": false
  }
}
```

| Field | Meaning |
|---|---|
| `status` / `exitCode` | `passed` / `0`, `failed` / `1`, or `invalid_input` / `2`. |
| `evidence` | Recomputed `passed`, scenario counts and fixed issue codes. It can pass while a separately requested expectation fails. |
| `expectations` | Each of `manifest`, `commit` and `projects` is `not_requested`, `matched` or `mismatch`; `commit` can also be `missing`. Every requested expectation must pass. |
| `explanation` | `null` by default. With `--explain`, the existing bounded explanation is one JSON string; it is human diagnostic text, not a structured API. |
| `error` | `null` for valid evidence, including a failed gate. Invalid input has the fixed code `invalid_input` and a generic message. |

Combine `--json` with any expectation or `--explain`, in any order after the report path. Malformed options, invalid expectation files, unreadable reports and invalid evidence produce a single input-error JSON object when the `check` invocation contains `--json`. In that case `evidence`, `expectations` and `explanation` are `null`; no partial passing result is emitted. The usual validation paths write no extra human text or diagnostics to stderr in JSON mode.

Default JSON excludes manifest contents, report/expectation paths, revision values, project names, raw failure messages and test titles. Opt-in `--explain` includes the same escaped declared identifiers as the terminal explanation; identifiers must still be free of sensitive data. Results are deterministic for the same validated input and options and contain no timestamps. Offline checks still cannot prove freshness, origin, actual browser identity or application correctness.

The CLI creates no output file for `--json`. If your CI captures stdout, keep it separate from the input report and preserve the command's exit code. The composite Action retains its existing human logging; this option belongs to the CLI.

### Check the expected contract, revision and projects

Supply the independently authored current JSON manifest with `--expect-manifest current-flows.json`. FlowProof validates both manifests and compares their canonical digests. Ordering of fields and obligations does not create a mismatch; changes to the contract do. A report that passes only its older embedded contract fails this gate.

Supply an exact 40- or 64-hex revision with `--expect-commit` (case-insensitive). The reporter records a supported `GITHUB_SHA` when present. A missing, abbreviated or different recorded revision fails the gate.

Supply an independently authored JSON array with `--expect-projects projects.json` to require the intended Playwright project set. A successful Chromium-only run can otherwise pass its own contract even when you intended Chromium, Firefox and WebKit. Missing or unexpected projects fail the expectation; order is ignored, but names are case-sensitive and are not trimmed or normalized.

For the one-project suite above, author `projects.json` as:

```json
["chromium"]
```

For the repository's three-browser demo, use `["chromium", "firefox", "webkit"]`. Names follow the same validation as report projects: strings of at most 128 UTF-16 code units without ASCII control characters. Spaces and Unicode are supported. `[""]` represents the unnamed default project; an empty array or duplicate names are invalid. Never derive the expected project list or manifest from the report being checked.

Replace the illustrative full revision below with the expected revision from your CI job:

```sh
npx --no-install flowproof-contracts check flowproof-report/report.json --expect-manifest current-flows.json --expect-commit 0123456789abcdef0123456789abcdef01234567 --expect-projects projects.json --explain
```

All three options are independent, may appear in any order after the report path, and may be combined with `--explain`. Each may appear only once. Every supplied expectation and the recomputed evidence must pass. A valid mismatch or missing recorded revision exits 1; an invalid expected manifest/project list, invalid full revision or malformed option exits 2. Only match statuses are printed, not the supplied identifiers, project names or manifest contents. Calls without expectations keep their previous behavior.

These checks compare declared values; they do not authenticate origin, prove freshness or verify that a project name represents a particular browser/runtime. A stale report from the same revision with the same contract and project set can still match. Use fresh output from the same current job. Every applicable scenario remains required in every recorded project; this option does not add per-project scenario applicability.

`render` refuses an output that is the input report itself or an alias of it: it exits with `2` and keeps the JSON source. Rendering to a different existing HTML file remains supported.

Flaky retries fail by default. Reporter option `failOnFlaky: false` permits evaluation of a complete latest passing attempt while retaining the flaky flag. It never combines obligations across retries.

Sharding and blob-report merging are unsupported. Retrying assertion containers with transient nested failures, including `expect.toPass` and `expect.poll`, are also outside the supported verification contract. See [the full boundaries](docs/NOT_SUPPORTED.md).

The GitHub Action in 0.4.0 adds optional `expected-projects` (workspace-relative JSON array path), alongside `expected-manifest` and `expected-commit` from 0.3.0. All default to empty, preserving the original behavior. Author the expected files independently of the report. When available, pin the verified release source commit or use `TosunDebug/flowproof@v0.6.0`. Marketplace listing is separate and is not claimed.

```yaml
- uses: TosunDebug/flowproof@v0.6.0
  with:
    report: flowproof-report/report.json
    expected-manifest: current-flows.json
    expected-projects: projects.json
    expected-commit: ${{ github.sha }}
```

## Data handling

Reports contain the supplied contract and minimal technical outcomes. FlowProof does not automatically collect request bodies, cookies, full headers, DOM snapshots, screenshots, video, or traces. It avoids raw expectation arguments and failure messages.

Playwright's own artifacts are separate. Keep the manifest synthetic, inspect generated files before sharing, and enable additional artifacts only when their contents are appropriate.

## Compatibility and release evidence

**Version guide: 0.6.0.** These instructions target `@tosundebug/flowproof@0.6.0`. The optional `check --json` output requires 0.5.0. The optional `--expect-projects` check requires 0.4.0. The `--expect-manifest` and `--expect-commit` checks require 0.3.0. The `init --demo` and `check --explain` commands were added in 0.2.0; the published 0.1.0 release provides the manual API and the original validate/check/render commands. Check [npm versions](https://www.npmjs.com/package/@tosundebug/flowproof?activeTab=versions) for availability and the [version-specific release notes](https://github.com/TosunDebug/flowproof/releases) for executed validation. The unscoped `flowproof` package is a different project.

The integration target remains Playwright 1.66.1. The package engine range remains Node `>=22.14.0 <27`; the recorded release matrix uses the Node 22/24/26 lines. An engine range is not proof that every intervening Node release was tested.

Historical [v0.1.0 release evidence](https://github.com/TosunDebug/flowproof/releases/tag/v0.1.0) records 43 unit and 30 real-runner tests on Ubuntu Node 22.24.0, 24.24.0 and 26.15.0, and Windows Node 24.24.0. Browser and packed-consumer checks ran on the two Node 24 environments; those steps were NOT_RUN on Node 22/26. Its separate registry consumer was Windows Node v24.19.0 with Chromium.

Use the [version-specific release evidence](https://github.com/TosunDebug/flowproof/releases) for actual checks, environment, independent review, package/registry installation and external CI results, including the historical v0.2.0 release. The earlier version's successful checks are not validation of a later version. Unrun checks remain NOT_RUN.

## Paid companion

[FlowProof Delta](https://tools.webboss.com.tr/tools/flowproof-delta) is a separate paid product. Reads the Playwright JSON report and spec files. Finds steps without assertions, missing await, fixed waits and checks lost between releases. Sales are not open yet. This repository stays free under the MIT license.

## License

MIT. Dependency licenses and notices remain applicable. See the repository license and release materials.
