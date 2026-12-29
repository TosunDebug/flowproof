import fs, { type BigIntStats } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export type InitErrorCode =
  | 'invalid_directory'
  | 'parent_unavailable'
  | 'target_exists'
  | 'write_failed'
  | 'cleanup_incomplete';

export class InitError extends Error {
  constructor(readonly code: InitErrorCode) {
    super('FlowProof init: ' + code);
    this.name = 'InitError';
  }
}

export interface InitResult {
  directory: string;
  files: string[];
}

interface OwnedFile {
  path: string;
  state: BigIntStats;
  bytes: Buffer;
}

function identity(a: BigIntStats, b: BigIntStats): boolean {
  return a.dev === b.dev && a.ino === b.ino && a.birthtimeNs === b.birthtimeNs;
}

function sameState(a: BigIntStats, b: BigIntStats): boolean {
  return identity(a, b) && a.mode === b.mode && a.size === b.size &&
    a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}

function ownsDirectory(directory: string, owner: BigIntStats): boolean {
  try {
    const state = fs.lstatSync(directory, { bigint: true });
    return state.isDirectory() && !state.isSymbolicLink() && identity(state, owner);
  } catch {
    return false;
  }
}

function unchanged(file: OwnedFile): boolean {
  let descriptor: number | undefined;
  try {
    const state = fs.lstatSync(file.path, { bigint: true });
    if (!state.isFile() || state.isSymbolicLink() || !sameState(state, file.state)) return false;
    descriptor = fs.openSync(file.path, 'r');
    if (!sameState(fs.fstatSync(descriptor, { bigint: true }), file.state)) return false;
    if (!fs.readFileSync(descriptor).equals(file.bytes)) return false;
    return sameState(fs.lstatSync(file.path, { bigint: true }), file.state);
  } catch {
    return false;
  } finally {
    if (descriptor !== undefined) {
      try { fs.closeSync(descriptor); } catch { /* A failed check never permits deletion. */ }
    }
  }
}

function missing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/** Remove only unchanged files we created, then the same empty directory. */
function cleanup(directory: string, owner: BigIntStats, files: OwnedFile[]): boolean {
  if (!ownsDirectory(directory, owner)) return false;
  let complete = true;
  for (const file of [...files].reverse()) {
    try {
      fs.lstatSync(file.path);
    } catch (error) {
      if (missing(error)) continue;
      complete = false;
      continue;
    }
    if (!ownsDirectory(directory, owner)) return false;
    if (!unchanged(file)) {
      complete = false;
      continue;
    }
    try {
      fs.unlinkSync(file.path);
    } catch (error) {
      if (!missing(error)) complete = false;
    }
  }
  if (!ownsDirectory(directory, owner)) return false;
  try {
    fs.rmdirSync(directory);
  } catch {
    return false;
  }
  return complete;
}

/** Generate a synthetic demo offline; creation is not a verified test result. */
export function initializeDemo(directory: string = 'flowproof-demo'): InitResult {
  if (typeof directory !== 'string' || directory.trim().length === 0 ||
      /[\u0000-\u001f\u007f]/.test(directory)) {
    throw new InitError('invalid_directory');
  }

  let target: string;
  try {
    const requested = resolve(directory);
    const parent = fs.realpathSync(dirname(requested));
    if (!fs.statSync(parent).isDirectory()) throw new Error('Parent is not a directory');
    target = join(parent, basename(requested));
  } catch {
    throw new InitError('parent_unavailable');
  }

  // All names and bytes are fixed before acquiring a new destination.
  const templates = Object.entries(TEMPLATES).map(([name, value]) => ({
    name, bytes: Buffer.from(value, 'utf8'),
  }));
  try {
    fs.mkdirSync(target, { mode: 0o700 });
  } catch (error) {
    let exists = false;
    try { fs.lstatSync(target); exists = true; } catch { /* No ownership acquired. */ }
    throw new InitError(exists ||
      (error instanceof Error && 'code' in error && error.code === 'EEXIST')
      ? 'target_exists' : 'write_failed');
  }

  let owner: BigIntStats | undefined;
  const files: OwnedFile[] = [];
  try {
    owner = fs.lstatSync(target, { bigint: true });
    if (!owner.isDirectory() || owner.isSymbolicLink()) throw new Error('Destination changed');
    for (const template of templates) {
      if (!ownsDirectory(target, owner)) throw new Error('Destination changed');
      const path = join(target, template.name);
      const descriptor = fs.openSync(path, 'wx', 0o600);
      let file: OwnedFile | undefined;
      try {
        file = { path, state: fs.fstatSync(descriptor, { bigint: true }), bytes: Buffer.alloc(0) };
        files.push(file);
        let written = 0;
        while (written < template.bytes.length) {
          const count = fs.writeSync(descriptor, template.bytes, written, template.bytes.length - written);
          if (!Number.isSafeInteger(count) || count <= 0 || count > template.bytes.length - written) {
            throw new Error('Incomplete write');
          }
          written += count;
          file.bytes = template.bytes.subarray(0, written);
          file.state = fs.fstatSync(descriptor, { bigint: true });
        }
      } finally {
        fs.closeSync(descriptor);
      }
      const state = fs.lstatSync(path, { bigint: true });
      if (!identity(state, file.state)) throw new Error('File changed');
      file.state = state;
    }
    if (!ownsDirectory(target, owner) || files.some(file => !unchanged(file))) {
      throw new Error('Destination changed');
    }
    return { directory: target, files: templates.map(template => template.name) };
  } catch {
    const removed = owner !== undefined && cleanup(target, owner, files);
    throw new InitError(removed ? 'write_failed' : 'cleanup_incomplete');
  }
}

const TEMPLATES: Readonly<Record<string, string>> = {
  "package.json": `{
  "private": true,
  "type": "module",
  "scripts": {
    "test": "playwright test --config playwright.flowproof.config.ts && flowproof-contracts check flowproof-report/report.json --explain"
  }
}
`,
  "playwright.flowproof.config.ts": `import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { manifest } from './flow-manifest.js';

const directory = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.FLOWPROOF_DEMO_PORT ?? '4173');
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error('Invalid demo port');
}
const baseURL = 'http://127.0.0.1:' + port;

export default defineConfig({
  testDir: directory,
  testMatch: 'save.flow.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 15000,
  expect: { timeout: 5000 },
  outputDir: join(directory, 'test-results'),
  reporter: [
    ['list'],
    ['@tosundebug/flowproof/reporter', {
      manifest,
      outputDir: join(directory, 'flowproof-report'),
    }],
  ],
  use: {
    baseURL,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'node server.mjs',
    cwd: directory,
    url: baseURL + '/health',
    reuseExistingServer: false,
    timeout: 15000,
    env: { FLOWPROOF_DEMO_PORT: String(port) },
  },
});
`,
  "flow-manifest.ts": `import { validateManifest } from '@tosundebug/flowproof';

export const manifest = validateManifest({
  schemaVersion: 1,
  flows: [{
    id: 'record-save',
    page: '/',
    scenarios: [{
      id: 'happy',
      kind: 'happy_path',
      requiredSteps: ['open', 'save', 'reload'],
      requiredAssertions: ['api-status', 'api-business', 'saved', 'persisted'],
    }],
  }],
});
`,
  "save.flow.ts": `import { expect } from '@playwright/test';
import { createFlowTest } from '@tosundebug/flowproof/playwright';
import { manifest } from './flow-manifest.js';

const test = createFlowTest(manifest);

test('save survives a page reload', async ({ page, flow }) => {
  await flow.run('record-save', 'happy', async (f) => {
    await f.step('open', async () => {
      await page.goto('/');
      await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
      await page.getByLabel('Name', { exact: true }).fill('Sample task');
    });

    const response = await f.step('save', async () => {
      const pending = page.waitForResponse((value) =>
        new URL(value.url()).pathname === '/api/records' &&
        value.request().method() === 'POST'
      );
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      return await pending;
    });

    await f.check('api-status', () => expect(response.status()).toBe(201));
    const saved = await response.json();
    await f.check('api-business', async () => {
      expect(saved).toMatchObject({ ok: true, name: 'Sample task' });
      expect(saved.id).toMatch(/^[0-9a-f-]{36}$/);
    });
    await f.check('saved', () => expect(page.getByRole('status')).toHaveText('Saved'));
    await f.step('reload', () => page.reload());
    await f.check('persisted', async () => {
      await expect(page.getByTestId('saved-name')).toHaveText('Sample task');
      await expect(page.getByTestId('saved-id')).toHaveText(saved.id);
      const state = await (await page.request.get('/api/records')).json();
      expect(state.records).toEqual([{ id: saved.id, name: 'Sample task' }]);
    });
  });
});
`,
  "server.mjs": `import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const packageURL = pathToFileURL(require.resolve('@tosundebug/flowproof/package.json'));
await import(new URL('examples/crud/server.mjs', packageURL).href);
`,
  "README.md": `# FlowProof synthetic demo / Sentetik demo

This scaffold tests the packaged local example. Creating it does not run a test.
A passing demo verifies its declared sample contract, not your application's behavior.

Bu iskelet paket içindeki yerel örneği test eder. Dosyaların oluşturulması test çalıştırmaz.
Başarılı demo, tanımlı örnek sözleşmesini doğrular; sizin uygulamanızın davranışını doğrulamaz.

## Run / Çalıştırma

Use the release-tested Node 22/24/26 lines (engine >=22.14.0 <27), Playwright 1.66.1,
and a locally installed @tosundebug/flowproof in this directory or an ancestor.
Node 23/25 fall within the engine range but are not in the recorded test matrix.
From this demo directory, install Chromium manually if needed, then run:

Sürümde test edilen Node 22/24/26 serilerini (engine >=22.14.0 <27), Playwright 1.66.1'i ve
bu dizinde ya da üst dizininde yerel kurulu @tosundebug/flowproof paketini kullanın.
Node 23/25 engine aralığındadır ancak kayıtlı test matrisinde yer almaz.
Bu demo dizininden, gerekirse Chromium'u elle kurduktan sonra çalıştırın:

\`\`\`sh
npx --no-install playwright install chromium
npm test
\`\`\`

\`npm test\` uses only playwright.flowproof.config.ts, starts and stops its own loopback
server, and checks the report only after Playwright succeeds. An occupied port fails.
The default port is 4173; FLOWPROOF_DEMO_PORT may select another port from 1024–65535.
No dependencies or browsers were installed by init.

\`npm test\` yalnız playwright.flowproof.config.ts dosyasını kullanır, kendi yerel
sunucusunu başlatıp durdurur ve Playwright başarılı olursa raporu kontrol eder.
Dolu port hata verir. Varsayılan 4173 portu, FLOWPROOF_DEMO_PORT ile 1024–65535
aralığında değiştirilebilir. Init bağımlılık veya tarayıcı kurmadı.

## Reports / Raporlar

Reports are flowproof-report/report.json and flowproof-report/index.html inside this demo directory;
Playwright artifacts are under test-results. To inspect the current report:

Raporlar bu demo dizinindeki flowproof-report/report.json ve flowproof-report/index.html dosyalarıdır;
Playwright çıktıları test-results altındadır. Mevcut raporu incelemek için:

\`\`\`sh
npx --no-install flowproof-contracts check flowproof-report/report.json --explain
\`\`\`

An offline check does not prove freshness or origin. Keep the runner's failure status;
do not substitute an older report after a failed run. Use synthetic data only.

Çevrimdışı kontrol güncelliği veya kaynağı kanıtlamaz. Runner hata durumunu koruyun;
başarısız çalıştırmanın yerine eski bir rapor kullanmayın. Yalnız sentetik veri kullanın.
`,
  ".gitignore": `flowproof-report/
test-results/
`
};
