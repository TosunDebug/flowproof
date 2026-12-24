import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const workspace = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const cli = join(workspace, 'node_modules', 'playwright', 'cli.js');
const reporterPath = join(workspace, 'dist', 'reporter.js');
const helperUrl = pathToFileURL(join(workspace, 'dist', 'playwright.js')).href;
const temporaryRoot = join(workspace, '.tmp', 'runner-cases');
await mkdir(temporaryRoot, { recursive: true });
const runRoot = await mkdtemp(join(temporaryRoot, 'run-'));
const MARKER = 'flowproof-runner-case-executed';
const CANARY = 'SYNTHETIC_CANARY_7u9';
const MANIFEST = { schemaVersion: 1, flows: [{ id: 'save', scenarios: [{
  id: 'happy', requiredSteps: ['submit'], requiredAssertions: ['api', 'persist'],
}] }] };
const STEP = "await f.step('submit', () => {});";
const API = "await f.check('api', () => expect(1).toBe(1));";
const PERSIST = "await f.check('persist', () => expect(2).toBe(2));";
const PROOF = "async function prove(flow) { await flow.run('save','happy',async f=>{" + STEP + API + PERSIST + "}); }";
const HAPPY = "test('complete contract', async ({ flow }) => { await prove(flow); });";
const within = body => "test('contract',async({flow},info)=>{ await flow.run('save','happy',async f=>{" + body + "}); });";

async function executeCase(name, source = HAPPY, options = {}) {
  const directory = join(runRoot, name);
  await mkdir(directory, { recursive: true });
  const outputDir = join(directory, options.blockOutput ? 'blocked-output' : 'report');
  if (options.blockOutput) await writeFile(outputDir, 'synthetic output collision', 'utf8');
  const spec = [
    "import { expect } from '@playwright/test';",
    'import { createFlowTest } from ' + JSON.stringify(helperUrl) + ';',
    "import { manifest } from './manifest.mjs';",
    'const test = createFlowTest(manifest);',
    'test.beforeEach(() => { console.log(' + JSON.stringify(MARKER) + '); });',
    PROOF, source,
  ].join('\n');
  const reporterOptions = {
    manifest: Object.hasOwn(options, 'reporterManifest') ? options.reporterManifest : MANIFEST,
    outputDir,
    ...(Object.hasOwn(options, 'failOnFlaky') ? { failOnFlaky: options.failOnFlaky } : {}),
  };
  const config = {
    testDir: directory, testMatch: '*.spec.mjs', timeout: 1800, globalTimeout: 15000,
    expect: { timeout: 150 }, workers: 1, retries: 0,
    outputDir: join(directory, 'artifacts'),
    reporter: [['list'], [reporterPath, reporterOptions]],
    ...options.config,
  };
  await writeFile(join(directory, 'manifest.mjs'), 'export const manifest = ' + JSON.stringify(MANIFEST) + ';\n', 'utf8');
  await writeFile(join(directory, 'case.spec.mjs'), spec, 'utf8');
  await writeFile(join(directory, 'playwright.config.mjs'), 'export default ' + JSON.stringify(config, null, 2) + ';\n', 'utf8');
  const args = [cli, 'test', '--config', join(directory, 'playwright.config.mjs'), ...(options.args ?? [])];
  const started = Date.now();
  const childResult = await new Promise(resolveResult => {
    const child = spawn(process.execPath, args, {
      cwd: workspace,
      env: { ...process.env, CI: '1', NO_COLOR: '1', FORCE_COLOR: '0', ...options.env },
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let launchError = null;
    let timedOut = false;
    child.stdout.on('data', data => { stdout += data.toString('utf8'); });
    child.stderr.on('data', data => { stderr += data.toString('utf8'); });
    child.on('error', error => { launchError = error.code ?? error.name; });
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, 30000);
    timer.unref();
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolveResult({ code, signal, stdout, stderr, timedOut, launchError, durationMs: Date.now() - started });
    });
  });
  await writeFile(join(directory, 'stdout.txt'), childResult.stdout, 'utf8');
  await writeFile(join(directory, 'stderr.txt'), childResult.stderr, 'utf8');
  await writeFile(join(directory, 'process.json'), JSON.stringify({
    code: childResult.code, signal: childResult.signal, timedOut: childResult.timedOut,
    launchError: childResult.launchError, durationMs: childResult.durationMs,
  }, null, 2), 'utf8');
  let envelope;
  let reportText = '';
  let html = '';
  try {
    reportText = await readFile(join(outputDir, 'report.json'), 'utf8');
    envelope = JSON.parse(reportText);
    html = await readFile(join(outputDir, 'index.html'), 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
  }
  const result = { ...childResult, directory, envelope, reportText, html };
  const diagnostic = result.stdout.slice(-6000) + '\n' + result.stderr.slice(-3000);
  assert.equal(result.launchError, null, diagnostic);
  assert.equal(result.timedOut, false, 'harness timeout is not a valid test outcome');
  assert.equal(result.signal, null, diagnostic);
  assert.ok(result.stdout.includes(MARKER), 'fixture did not execute; environment errors are not valid negative results\n' + diagnostic);
  return result;
}

function assertPassed(result) {
  const diagnostic = result.stdout + '\n' + result.stderr;
  assert.equal(result.code, 0, diagnostic);
  assert.equal(result.envelope?.result?.passed, true, diagnostic);
  assert.ok(result.envelope.run.attempts.length > 0);
}
function assertRejected(result, issue) {
  const diagnostic = result.stdout + '\n' + result.stderr;
  assert.notEqual(result.code, 0, diagnostic);
  assert.equal(result.envelope?.result?.passed, false, diagnostic);
  assert.ok(result.envelope.run.attempts.length > 0, 'missing genuine test attempts');
  if (issue) assert.ok(result.envelope.result.issues.includes(issue),
    'missing expected reason ' + issue + '\n' + JSON.stringify(result.envelope.result));
}
function assertPrivate(result) {
  assert.ok(result.stdout.includes(CANARY), 'the synthetic canary must really be exercised');
  assert.equal(result.reportText.includes(CANARY), false);
  assert.equal(result.html.includes(CANARY), false);
}

const cases = [
  {
    name: 'real expectations verify',
    source: HAPPY,
    verify(result) {
      assertPassed(result);
      assert.equal(result.envelope.result.summary.verified, 1);
      const assertions = result.envelope.run.attempts[0].sessions[0].assertions;
      assert.equal(assertions.length, 2);
      assert.ok(assertions.every(item => item.status === 'passed' && item.expectCount >= 1));
    },
  },
  {
    name: 'no-op check rejects',
    source: within(STEP + "await f.check('api',()=>{});" + PERSIST),
    verify(result) {
      assertRejected(result, 'no_expectation');
      assert.equal(result.envelope.run.attempts[0].status, 'passed');
    },
  },
  {
    name: 'missing assertion rejects',
    source: within(STEP + API),
    verify(result) {
      assertRejected(result, 'missing_assertion');
      assert.equal(result.envelope.run.attempts[0].status, 'passed');
    },
  },
  {
    name: 'missing required step rejects',
    source: within(API + PERSIST),
    verify: result => assertRejected(result, 'missing_step'),
  },
  {
    name: 'caught hard expectation remains failed',
    source: within(STEP + "await f.check('api',()=>{try{expect(1).toBe(2);}catch{}});" + PERSIST),
    verify(result) {
      assertRejected(result, 'assertion_failed');
      assert.equal(result.envelope.run.attempts[0].sessions[0].assertions.find(a => a.id === 'api').status, 'failed');
    },
  },
  {
    name: 'soft expectation prevents verification',
    source: within(STEP + "await f.check('api',()=>expect.soft(1).toBe(2));" + PERSIST),
    verify(result) {
      assertRejected(result, 'assertion_failed');
      assert.equal(result.envelope.run.attempts[0].hasErrors, true);
    },
  },
  {
    name: 'timeout is a genuine timedOut result',
    source: within("test.setTimeout(350);" + STEP + "await f.check('api',()=>new Promise(()=>{}));"),
    verify(result) {
      assertRejected(result, 'failed_test');
      assert.equal(result.envelope.run.attempts[0].status, 'timedOut');
    },
  },
  {
    name: 'expected test failure is not verification',
    source: "test('expected fail',async({flow})=>{test.fail();await flow.run('save','happy',async f=>{" +
      STEP + "await f.check('api',()=>expect(1).toBe(2));});});",
    verify(result) {
      assertRejected(result, 'unexpected_test_status');
      assert.equal(result.envelope.run.attempts[0].expectedStatus, 'failed');
      assert.equal(result.envelope.run.attempts[0].status, 'failed');
    },
  },
  {
    name: 'afterEach failure invalidates completed checks',
    source: "test.afterEach(()=>{throw new Error('synthetic-afterEach');});" + HAPPY,
    verify(result) {
      assertRejected(result, 'failed_test');
      assert.equal(result.envelope.run.attempts[0].sessions[0].complete, true);
      assert.match(result.stdout, /synthetic-afterEach/);
    },
  },
  {
    name: 'afterAll failure prevents passing gate',
    source: "test.afterAll(()=>{throw new Error('synthetic-afterAll');});" + HAPPY,
    verify(result) {
      assertRejected(result);
      assert.ok(result.envelope.result.issues.some(issue => ['failed_test','global_error','run_failed'].includes(issue)));
      assert.match(result.stdout, /synthetic-afterAll/);
    },
  },
  {
    name: 'unawaited run is rejected',
    source: "test('unawaited run',async({flow})=>{void flow.run('save','happy',async f=>{" +
      STEP + "await new Promise(resolve=>setTimeout(resolve,250));" + API + PERSIST + "}).catch(()=>{});});",
    verify(result) {
      assertRejected(result, 'failed_test');
      assert.match(result.stdout, /incomplete or invalid fixture lifecycle/);
    },
  },
  {
    name: 'unawaited check is rejected',
    source: within(STEP + "void f.check('api',async()=>{await new Promise(resolve=>setTimeout(resolve,250));expect(1).toBe(1);}).catch(()=>{});" + PERSIST),
    verify(result) {
      assertRejected(result, 'failed_test');
      assert.match(result.stdout, /unfinished work/);
    },
  },
  {
    name: 'unknown flow remains unspecified',
    source: "test('unknown flow',async({flow})=>{await flow.run('unknown','happy',async()=>{});});",
    verify(result) {
      assertRejected(result, 'unknown_flow');
      assert.equal(result.envelope.result.summary.unspecified, 1);
    },
  },
  {
    name: 'duplicate session cannot replace proof',
    source: "test('duplicate session',async({flow})=>{await prove(flow);await prove(flow);});",
    verify(result) {
      assertRejected(result, 'failed_test');
      assert.match(result.stdout, /duplicate, nested or closed session/);
    },
  },
  {
    name: 'duplicate check cannot count twice',
    source: within(STEP + API + PERSIST + API),
    verify(result) {
      assertRejected(result, 'failed_test');
      assert.match(result.stdout, /unknown, duplicate or closed obligation/);
    },
  },
  {
    name: 'unknown check causes lifecycle failure',
    source: within(STEP + "await f.check('unknown',()=>expect(1).toBe(1));"),
    verify(result) {
      assertRejected(result, 'failed_test');
      assert.match(result.stdout, /unknown, duplicate or closed obligation/);
    },
  },
  {
    name: 'retries cannot combine assertion sets',
    source: "test('split retry',async({flow},info)=>{await flow.run('save','happy',async f=>{" + STEP +
      "if(info.retry===0){" + API + "}else{" + PERSIST +
      "}});if(info.retry===0)throw new Error('synthetic-first-attempt');});",
    options: { config: { retries: 1 }, failOnFlaky: false },
    verify(result) {
      assertRejected(result, 'missing_assertion');
      assert.equal(result.envelope.run.attempts.length, 2);
      assert.equal(result.envelope.result.summary.verified, 0);
      assert.equal(result.envelope.result.scenarios[0].flaky, true);
    },
  },
  {
    name: 'missing latest retry session cannot reuse old proof',
    source: "test('missing retry session',async({flow},info)=>{if(info.retry===0){await prove(flow);throw new Error('synthetic-first-attempt');}});",
    options: { config: { retries: 1 }, failOnFlaky: false },
    verify(result) {
      assertRejected(result, 'missing_scenario');
      assert.equal(result.envelope.run.attempts.length, 2);
      assert.equal(result.envelope.run.attempts.find(a => a.retry === 1).sessions.length, 0);
      assert.equal(result.envelope.result.summary.verified, 0);
    },
  },
  {
    name: 'flaky complete evidence rejects by default',
    source: "test('flaky',async({flow},info)=>{await prove(flow);if(info.retry===0)throw new Error('synthetic-first-attempt');});",
    options: { config: { retries: 1 } },
    verify(result) {
      assertRejected(result, 'flaky_test');
      assert.equal(result.envelope.run.attempts.find(a => a.retry === 1).status, 'passed');
    },
  },
  {
    name: 'flaky opt-out preserves history',
    source: "test('flaky allowed',async({flow},info)=>{await prove(flow);if(info.retry===0)throw new Error('synthetic-first-attempt');});",
    options: { config: { retries: 1 }, failOnFlaky: false },
    verify(result) {
      assertPassed(result);
      assert.equal(result.envelope.run.attempts.length, 2);
      assert.equal(result.envelope.result.scenarios[0].flaky, true);
    },
  },
  {
    name: 'parallel repeat trials stay separate',
    source: "test('parallel A',async({flow})=>{await prove(flow);});test('parallel B',async({flow})=>{await prove(flow);});",
    options: { config: { workers: 2, fullyParallel: true, repeatEach: 2 } },
    verify(result) {
      assertPassed(result);
      assert.equal(result.envelope.run.attempts.length, 4);
      assert.equal(result.envelope.result.summary.verified, 1);
      assert.equal(result.envelope.result.scenarios[0].tests.length, 4);
    },
  },
  {
    name: 'one repeat cannot cover an incomplete repeat',
    source: within(STEP + API + "if(info.repeatEachIndex===0){" + PERSIST + "}"),
    options: { config: { workers: 2, fullyParallel: true, repeatEach: 2 } },
    verify(result) {
      assertRejected(result, 'missing_assertion');
      assert.equal(result.envelope.run.attempts.length, 2);
      assert.equal(result.envelope.result.summary.verified, 0);
    },
  },
  {
    name: 'every configured project needs complete proof',
    source: within(STEP + API + "if(info.project.name==='complete'){" + PERSIST + "}"),
    options: { config: { projects: [{ name: 'complete' }, { name: 'incomplete' }] } },
    verify(result) {
      assertRejected(result, 'missing_assertion');
      assert.equal(result.envelope.result.summary.verified, 1);
      assert.equal(result.envelope.result.summary.notRun, 1);
    },
  },
  {
    name: 'explicit sharding fails honestly',
    options: { args: ['--shard=1/1'] },
    verify(result) {
      assertRejected(result, 'unsupported_sharding');
      assert.equal(result.envelope.run.attempts[0].status, 'passed');
    },
  },
  {
    name: 'malformed manifest cannot leave successful report',
    options: { reporterManifest: { schemaVersion: 2, flows: [] } },
    verify(result) {
      assert.notEqual(result.code, 0);
      assert.equal(result.envelope?.state, 'invalid');
      assert.notEqual(result.envelope?.result?.passed, true);
      assert.match(result.stderr, /report generation failed/);
    },
  },
  {
    name: 'output path failure controls exit status',
    options: { blockOutput: true },
    verify(result) {
      assert.notEqual(result.code, 0);
      assert.equal(result.envelope, undefined);
      assert.match(result.stderr, /report generation failed/);
    },
  },
  {
    name: 'caught invalid flow id remains sticky',
    source: "test('caught invalid flow id',async({flow})=>{try{await flow.run('bad:id','happy',async()=>{});}catch{}await prove(flow);});",
    verify(result) {
      assertRejected(result, 'failed_test');
      assert.match(result.stdout, /incomplete or invalid fixture lifecycle/);
    },
  },
  {
    name: 'caught invalid check id remains sticky',
    source: within("try{await f.check('bad:id',()=>expect(1).toBe(1));}catch{}" + STEP + API + PERSIST),
    verify(result) {
      assertRejected(result, 'failed_test');
      assert.match(result.stdout, /incomplete or invalid fixture lifecycle/);
    },
  },
  {
    name: 'success titles and expectation values stay out of report',
    source: "test('" + CANARY + " title',async({flow})=>{console.log('" + CANARY + "');await flow.run('save','happy',async f=>{" +
      STEP + "await f.check('api',()=>expect('" + CANARY + "').toBe('" + CANARY + "'));" + PERSIST + "});});",
    verify(result) { assertPassed(result); assertPrivate(result); },
  },
  {
    name: 'failure title message and actual value stay out of report',
    source: "test('" + CANARY + " error title',async({flow})=>{test.fail();await flow.run('save','happy',async f=>{" +
      STEP + "await f.check('api',()=>expect('" + CANARY + "','" + CANARY + " message').toBe('different'));" +
      PERSIST + "});});",
    verify(result) {
      assertRejected(result, 'assertion_failed');
      assertPrivate(result);
    },
  },
];

for (const [index, entry] of cases.entries()) {
  test('runner: ' + entry.name, { timeout: 40000 }, async () => {
    const result = await executeCase(String(index + 1).padStart(2, '0'), entry.source ?? HAPPY, entry.options ?? {});
    entry.verify(result);
  });
}

test('selected project subset needs an independently expected full project set', async () => {
  const requiredProjects = ['chromium', 'firefox', 'webkit'];
  const partial = await executeCase('selected-project-expectation', HAPPY, {
    config: { projects: requiredProjects.map(name => ({ name })) },
    args: ['--project=chromium'],
  });
  assertPassed(partial);
  assert.deepEqual(partial.envelope.run.projects, ['chromium']);
  const expected = join(partial.directory, 'authored-projects.json');
  await writeFile(expected, JSON.stringify(requiredProjects), 'utf8');
  const checked = spawnSync(process.execPath, [join(workspace, 'dist/cli.js'), 'check',
    join(partial.directory, 'report/report.json'), '--expect-projects', expected],
    { encoding: 'utf8', timeout: 15000 });
  assert.equal(checked.error, undefined);
  assert.equal(checked.status, 1, checked.stdout + checked.stderr);
  assert.match(checked.stdout, /Expected projects: mismatch\./);
});

test('full project matrix satisfies independent manifest, commit and project expectations', async () => {
  const requiredProjects = ['chromium', 'firefox', 'webkit'];
  const revision = 'a'.repeat(40);
  const complete = await executeCase('complete-project-expectations', HAPPY, {
    config: { projects: requiredProjects.map(name => ({ name })) },
    env: { GITHUB_SHA: revision },
  });
  assertPassed(complete);
  assert.deepEqual(complete.envelope.run.projects, requiredProjects);
  const expectedProjects = join(complete.directory, 'authored-projects.json');
  const expectedManifest = join(complete.directory, 'authored-manifest.json');
  await writeFile(expectedProjects, JSON.stringify(requiredProjects), 'utf8');
  await writeFile(expectedManifest, JSON.stringify(MANIFEST), 'utf8');
  const checked = spawnSync(process.execPath, [join(workspace, 'dist/cli.js'), 'check',
    join(complete.directory, 'report/report.json'), '--expect-projects', expectedProjects,
    '--expect-manifest', expectedManifest, '--expect-commit', revision],
    { encoding: 'utf8', timeout: 15000 });
  assert.equal(checked.error, undefined);
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  assert.match(checked.stdout, /Expected projects: matched\./);
  assert.match(checked.stdout, /Expected manifest: matched\./);
  assert.match(checked.stdout, /Expected commit: matched\./);
});

test('JSON CLI reports independently bound real runner success', async () => {
  const revision = 'a'.repeat(40);
  const complete = await executeCase('json-success', HAPPY, {
    config: { projects: [{ name: 'chromium' }] }, env: { GITHUB_SHA: revision },
  });
  assertPassed(complete);
  const expectedManifest = join(complete.directory, 'authored-manifest.json');
  const expectedProjects = join(complete.directory, 'authored-projects.json');
  await writeFile(expectedManifest, JSON.stringify(MANIFEST), 'utf8');
  await writeFile(expectedProjects, JSON.stringify(['chromium']), 'utf8');
  const args = [join(workspace, 'dist/cli.js'), 'check',
    join(complete.directory, 'report/report.json'), '--json', '--explain',
    '--expect-manifest', expectedManifest, '--expect-projects', expectedProjects,
    '--expect-commit', revision];
  const checked = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 15000 });
  assert.equal(checked.error, undefined);
  assert.equal(checked.signal, null);
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  assert.equal(checked.stderr, '');
  const output = JSON.parse(checked.stdout);
  assert.equal(output.kind, 'flowproof-check');
  assert.equal(output.status, 'passed');
  assert.equal(output.exitCode, 0);
  assert.equal(output.evidence.passed, true);
  assert.equal(output.evidence.summary.verified, 1);
  assert.deepEqual(output.expectations, { manifest: 'matched', commit: 'matched', projects: 'matched' });
  assert.match(output.explanation, /No failing or unrun scenario rows/);

  // A valid expectation mismatch differs from failed underlying evidence.
  await writeFile(expectedProjects, JSON.stringify(['chromium', 'webkit']), 'utf8');
  const mismatch = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 15000 });
  assert.equal(mismatch.error, undefined);
  assert.equal(mismatch.signal, null);
  assert.equal(mismatch.status, 1, mismatch.stdout + mismatch.stderr);
  const rejected = JSON.parse(mismatch.stdout);
  assert.equal(rejected.status, 'failed');
  assert.equal(rejected.evidence.passed, true);
  assert.equal(rejected.expectations.projects, 'mismatch');
});

test('JSON CLI preserves a real missing-assertion runner failure', async () => {
  const incomplete = await executeCase('json-missing-assertion', within(STEP + API));
  assertRejected(incomplete, 'missing_assertion');
  const checked = spawnSync(process.execPath, [join(workspace, 'dist/cli.js'), 'check',
    join(incomplete.directory, 'report/report.json'), '--json', '--explain'],
    { encoding: 'utf8', timeout: 15000 });
  assert.equal(checked.error, undefined);
  assert.equal(checked.signal, null);
  assert.equal(checked.status, 1, checked.stdout + checked.stderr);
  assert.equal(checked.stderr, '');
  const output = JSON.parse(checked.stdout);
  assert.equal(output.status, 'failed');
  assert.equal(output.exitCode, 1);
  assert.equal(output.evidence.passed, false);
  assert.ok(output.evidence.issues.includes('missing_assertion'));
  assert.match(output.explanation, /persist.*not_run/);
  assert.equal(output.error, null);
});
