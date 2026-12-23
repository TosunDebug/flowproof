# FlowProof by TosunDebug

Contract evidence for Playwright user flows.

FlowProof checks whether a test-defined operation completed all of its required steps and assertions in one Playwright test attempt. A save flow can require a successful API status, a successful business result, visible UI feedback, and the saved value after a reload.

**Release status: published.** [`@tosundebug/flowproof@0.1.0`](https://www.npmjs.com/package/@tosundebug/flowproof/v/0.1.0) is available on npm. See the [v0.1.0 release notes](https://github.com/TosunDebug/flowproof/releases/tag/v0.1.0) for verification results and their scope. The unscoped `flowproof` package is a different project.

[Türkçe rehber](docs/README.tr.md) · [Scope and limitations](docs/NOT_SUPPORTED.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

## What a passing result means

You define the contract. FlowProof requires actual Playwright expectations for named checks, records the resulting evidence, and evaluates completeness against that contract.

A verified result requires every required step and assertion in the same complete passing attempt. Earlier attempts, other tests, repeated runs, and other browser projects cannot supply missing obligations. A test marked as an expected failure cannot verify the flow. Later fixture teardown or afterEach errors still invalidate the result.

An empty check callback fails. The meaning of an assertion remains your responsibility: FlowProof cannot decide whether your test expresses the correct business rule or whether your manifest covers every important operation. See [NOT_SUPPORTED](docs/NOT_SUPPORTED.md).

## Try the synthetic demo from this checkout

```sh
npm ci
npx --no-install playwright install chromium firefox webkit
npm run build
npm run demo
npm run demo:broken
```

`npm run demo` runs the Playwright demo suite and starts/stops its local web server. It does not leave an application server running.

`npm run demo:broken` deliberately runs a lost-save defect. The inner Playwright run is expected to fail. The outer demonstration script returns success only when it confirms the intended persistence failure and the corresponding failed evidence gate. An outer exit code of zero does not mean the broken application passed.

The demo stores synthetic records in server memory for the browser context. The reload check demonstrates server-backed persistence across a page reload. It does not demonstrate database durability or survival of a server restart.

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

Install the published version from npm in your consumer project:

```sh
npm install --save-dev @tosundebug/flowproof@0.1.0 @playwright/test@1.66.1
```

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

An offline check does not prove the report's freshness, its association with the current commit or run, or its origin. In CI, check the report produced by the same current job and use a fresh output directory so an old successful file cannot substitute for a missing run.

| Command | Purpose |
|---|---|
| `flowproof-contracts validate flows.json` | Validate a JSON manifest. |
| `flowproof-contracts check flowproof-report/report.json` | Recompute the evidence gate. |
| `flowproof-contracts render flowproof-report/report.json flowproof.html` | Render a local HTML report. |

The CLI accepts JSON files; a TypeScript manifest module must first be represented as JSON for `validate`.

The `check` command exits with `0` for a verified contract, `1` for unmet obligations, and `2` for malformed input or processing errors. Use `npx --no-install flowproof-contracts` in an installed consumer so a missing local binary cannot resolve an unrelated registry package.

Flaky retries fail by default. Reporter option `failOnFlaky: false` permits evaluation of a complete latest passing attempt while retaining the flaky flag. It never combines obligations across retries.

Sharding and blob-report merging are unsupported in this initial version. Retrying assertion containers with transient nested failures, including `expect.toPass` and `expect.poll`, are also outside the supported verification contract. See [the full boundaries](docs/NOT_SUPPORTED.md).

The GitHub Action is available as `TosunDebug/flowproof@v0.1.0`. Pin `79679acc4b95c74ab8a369783736a89f9d0593ce` for an immutable code reference. Its report gate passed in the documented Node 24 hosted CI runs; see the [release notes](https://github.com/TosunDebug/flowproof/releases/tag/v0.1.0). Marketplace listing is separate and is not claimed.

## Data handling

Reports contain the supplied contract and minimal technical outcomes. FlowProof does not automatically collect request bodies, cookies, full headers, DOM snapshots, screenshots, video, or traces. It avoids raw expectation arguments and failure messages.

Playwright's own artifacts are separate. Keep the manifest synthetic, inspect generated files before sharing, and enable additional artifacts only when their contents are appropriate.

## Compatibility and release evidence

Playwright 1.66.1 is the initial integration target. Node 22, 24, and 26 are candidate runtime lines; only Node 24 was available locally when these documents were prepared. A planned matrix is not a tested support matrix.

The first release must list its actual runtime/browser checks, independent review, packed-consumer test, registry installation, and external CI result. Unrun checks remain NOT_RUN.

## License

MIT. Dependency licenses and notices remain applicable. See the repository license and release materials.
