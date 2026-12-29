import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const directory = mkdtempSync(join(tmpdir(), 'flowproof-json-check-'));
after(() => rmSync(directory, { recursive: true, force: true }));
const binary = resolve('dist/cli.js');
const revision = 'a'.repeat(40);
const limitations = { freshnessVerified: false, originVerified: false, browserIdentityVerified: false };
const notRequested = { manifest: 'not_requested', commit: 'not_requested', projects: 'not_requested' };
let sequence = 0;
function fixture() {
  return {
    schemaVersion: 1,
    manifest: { schemaVersion: 1, flows: [{ id: 'save', scenarios: [{
      id: 'happy', requiredAssertions: ['saved'], requiredSteps: ['submit'],
    }] }] },
    run: { projects: ['chromium'], status: 'passed', issues: [], commit: revision, attempts: [{
      testId: 'test_A', project: 'chromium', retry: 0, repeatEachIndex: 0,
      status: 'passed', expectedStatus: 'passed', hasErrors: false,
      sessions: [{ flowId: 'save', scenarioId: 'happy', complete: true, issues: [],
        steps: [{ id: 'submit', status: 'passed' }],
        assertions: [{ id: 'saved', status: 'passed', expectCount: 1 }],
      }],
    }] },
    result: { passed: false, issues: ['CANARY_STORED_RESULT'] },
  };
}
function file(data, suffix = 'input') {
  const path = join(directory, (++sequence) + '-' + suffix + '.json');
  writeFileSync(path, JSON.stringify(data));
  return path;
}
function invoke(...args) {
  return spawnSync(process.execPath, [binary, ...args], { encoding: 'utf8', timeout: 15000 });
}
function jsonResult(result, expectedExit) {
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  assert.equal(result.status, expectedExit, result.stdout + result.stderr);
  assert.equal(result.stderr, '');
  assert.ok(result.stdout.endsWith('\n'));
  const data = JSON.parse(result.stdout);
  assert.equal(data.schemaVersion, 1);
  assert.equal(data.kind, 'flowproof-check');
  assert.equal(data.exitCode, expectedExit);
  assert.deepEqual(data.limitations, limitations);
  assert.deepEqual(Object.keys(data), [
    'schemaVersion', 'kind', 'status', 'exitCode', 'evidence',
    'expectations', 'explanation', 'error', 'limitations',
  ]);
  return data;
}
function check(data, ...args) {
  return invoke('check', file(data, 'report'), '--json', ...args);
}
function invalid(result) {
  const data = jsonResult(result, 2);
  assert.equal(data.status, 'invalid_input');
  assert.equal(data.evidence, null);
  assert.equal(data.expectations, null);
  assert.equal(data.explanation, null);
  assert.deepEqual(data.error, {
    code: 'invalid_input',
    message: 'Invalid or unreadable input/output. No verified result was produced.',
  });
  assert.ok(!result.stdout.includes('CANARY_'));
  assert.ok(!result.stdout.includes(directory));
  return data;
}

test('plain check keeps its existing human output', () => {
  const result = invoke('check', file(fixture()));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'FlowProof: 1/1 declared scenario(s) verified; gate passed.\n');
  assert.equal(result.stderr, '');
});

test('JSON check returns a recomputed passing summary instead of stored result', () => {
  const result = check(fixture());
  const data = jsonResult(result, 0);
  assert.equal(data.status, 'passed');
  assert.equal(data.evidence.passed, true);
  assert.deepEqual(data.evidence.summary, {
    total: 1, defined: 1, executed: 1, verified: 1, failed: 0,
    notRun: 0, notApplicable: 0, unspecified: 0,
  });
  assert.deepEqual(data.evidence.issues, []);
  assert.deepEqual(data.expectations, notRequested);
  assert.equal(data.explanation, null);
  assert.equal(data.error, null);
  assert.ok(!result.stdout.includes('CANARY_'));
});

test('JSON failed evidence cannot be rescued by a stored passing result', () => {
  const value = fixture();
  value.run.attempts[0].sessions[0].assertions = [];
  value.result = { passed: true, summary: { verified: 999 }, raw: 'CANARY_RAW_FAILURE' };
  const result = check(value);
  const data = jsonResult(result, 1);
  assert.equal(data.status, 'failed');
  assert.equal(data.evidence.passed, false);
  assert.equal(data.evidence.summary.verified, 0);
  assert.ok(data.evidence.issues.includes('missing_assertion'));
  assert.equal(data.error, null);
  assert.ok(!result.stdout.includes('CANARY_'));
});

test('JSON distinguishes not-run evidence from a passing empty summary', () => {
  const value = fixture();
  value.run.attempts = [];
  const data = jsonResult(check(value), 1);
  assert.equal(data.evidence.summary.notRun, 1);
  assert.ok(data.evidence.issues.includes('empty_run'));
  assert.ok(data.evidence.issues.includes('missing_scenario'));
});

test('JSON reports every requested expectation and ignores option ordering', () => {
  const value = fixture();
  const report = file(value);
  const manifest = file(value.manifest);
  const projects = file(['chromium']);
  const first = invoke('check', report, '--json', '--expect-projects', projects,
    '--expect-commit', revision.toUpperCase(), '--expect-manifest', manifest);
  const second = invoke('check', report, '--expect-manifest', manifest,
    '--expect-commit', revision, '--expect-projects', projects, '--json');
  const data = jsonResult(first, 0);
  jsonResult(second, 0);
  assert.deepEqual(data.expectations, { manifest: 'matched', commit: 'matched', projects: 'matched' });
  assert.equal(first.stdout, second.stdout);
  assert.ok(!first.stdout.includes(revision));
  assert.ok(!first.stdout.includes('chromium'));
  assert.ok(!first.stdout.includes(report));
});

test('JSON exposes valid expectation mismatches independently of passing evidence', () => {
  const value = fixture();
  const changed = structuredClone(value.manifest);
  changed.flows[0].scenarios[0].requiredAssertions.push('reload');
  const data = jsonResult(check(value, '--expect-manifest', file(changed),
    '--expect-commit', 'b'.repeat(40), '--expect-projects', file(['firefox'])), 1);
  assert.equal(data.status, 'failed');
  assert.equal(data.evidence.passed, true);
  assert.deepEqual(data.expectations, { manifest: 'mismatch', commit: 'mismatch', projects: 'mismatch' });
});

test('JSON explicitly identifies a missing recorded revision', () => {
  const value = fixture();
  delete value.run.commit;
  const data = jsonResult(check(value, '--expect-commit', revision), 1);
  assert.deepEqual(data.expectations, { ...notRequested, commit: 'missing' });
  assert.equal(data.evidence.passed, true);
});

test('matching JSON expectations never hide failed obligations', () => {
  const value = fixture();
  value.run.attempts[0].sessions[0].steps = [];
  const data = jsonResult(check(value, '--expect-manifest', file(value.manifest),
    '--expect-commit', revision, '--expect-projects', file(['chromium'])), 1);
  assert.equal(data.status, 'failed');
  assert.equal(data.evidence.passed, false);
  assert.ok(data.evidence.issues.includes('missing_step'));
  assert.deepEqual(data.expectations, { manifest: 'matched', commit: 'matched', projects: 'matched' });
});

test('JSON explain embeds bounded diagnostics without a human preamble', () => {
  const value = fixture();
  value.run.attempts = [];
  for (let i = 0; i < 30; i++) value.manifest.flows[0].scenarios.push({
    id: 'missing_' + i, requiredAssertions: ['checked'],
  });
  const data = jsonResult(check(value, '--explain'), 1);
  assert.match(data.explanation, /missing_scenario/);
  assert.match(data.explanation, /6 more scenario row/);
  assert.match(data.explanation, /does not prove freshness or origin/);
  assert.ok(!data.explanation.includes('CANARY_'));
});

test('JSON explain keeps expectation failure separate from embedded evidence', () => {
  const data = jsonResult(check(fixture(), '--explain', '--expect-commit', 'b'.repeat(40)), 1);
  assert.equal(data.evidence.passed, true);
  assert.match(data.explanation, /embedded contract only; an identity expectation failed/);
});

test('JSON details expose recomputed bounded scenario and obligation statuses only when requested', () => {
  const value = fixture();
  value.run.attempts[0].sessions[0].assertions = [];
  value.result = { passed: true, raw: 'CANARY_RAW_RESULT' };
  const result = check(value, '--details');
  assert.equal(result.status, 1);
  const data = JSON.parse(result.stdout);
  assert.equal(data.status, 'failed');
  assert.deepEqual(data.details.scenarios, [{
    flowId:'save', scenarioId:'happy', project:'chromium', status:'not_run',
    issues:['missing_assertion'], flaky:false,
    assertions:[{id:'saved',status:'not_run'}], assertionsOmitted:0,
    steps:[{id:'submit',status:'verified'}], stepsOmitted:0,
  }]);
  assert.equal(data.details.scenariosOmitted,0);
  assert.ok(!result.stdout.includes('CANARY_RAW_RESULT'));
  assert.equal(JSON.parse(check(value).stdout).details,undefined);
});

test('JSON details bound large reports and require JSON mode', () => {
  const value=fixture();value.run.attempts=[];
  for(let i=0;i<30;i++) value.manifest.flows[0].scenarios.push({id:'missing_'+i,requiredAssertions:['checked']});
  const data=JSON.parse(check(value,'--details').stdout);
  assert.equal(data.details.scenarios.length,25);
  assert.equal(data.details.scenariosOmitted,6);
  const noJson=invoke('check',file(value),'--details');
  assert.equal(noJson.status,2);
});

test('JSON details bound per-scenario obligations and do not emit invalid input', () => {
  const value=fixture();
  for(let i=0;i<25;i++) value.manifest.flows[0].scenarios[0].requiredAssertions.push('extra_'+i);
  value.run.attempts=[];
  const data=JSON.parse(check(value,'--details').stdout);
  assert.equal(data.details.scenarios[0].assertions.length,20);
  assert.equal(data.details.scenarios[0].assertionsOmitted,6);
  const invalid=JSON.parse(invoke('check',file({bad:'CANARY'}),'--json','--details').stdout);
  assert.equal(invalid.status,'invalid_input');
  assert.equal(invalid.details,null);
  assert.ok(!JSON.stringify(invalid).includes('CANARY'));
});

test('JSON excludes supplied names and unrelated raw fields by default', () => {
  const value = fixture();
  const name = 'CANARY_PROJECT_"quoted"_\\_🧪';
  value.run.projects = [name];
  value.run.attempts[0].project = name;
  value.private = 'CANARY_UNKNOWN_ENVELOPE';
  const result = check(value, '--expect-projects', file([name]));
  jsonResult(result, 0);
  assert.ok(!result.stdout.includes('CANARY_'));
  // The existing evidence validator rejects unsupported attempt fields.
  // Preserve that rejection instead of accepting raw failure payloads.
  value.run.attempts[0].title = 'CANARY_TITLE';
  value.run.attempts[0].error = 'CANARY_RAW_ERROR';
  invalid(check(value));
});

test('JSON invalid report shapes and data do not produce a partial verified result', () => {
  for (const value of [null, [], {}, { schemaVersion: 2 },
    { ...fixture(), run: {} }, { ...fixture(), manifest: {} }]) invalid(check(value));
});

test('JSON missing malformed and oversized files use fixed input errors', () => {
  const malformed = file(fixture(), 'CANARY_MALFORMED');
  writeFileSync(malformed, '{"CANARY_MALFORMED":');
  invalid(invoke('check', malformed, '--json'));
  invalid(invoke('check', join(directory, 'CANARY_ABSENT.json'), '--json'));
  const oversized = file(null, 'CANARY_OVERSIZED');
  writeFileSync(oversized, ' '.repeat(16 * 1024 * 1024 + 1));
  invalid(invoke('check', oversized, '--json'));
});

test('JSON malformed options and missing report also return one input-error object', () => {
  const report = file(fixture());
  for (const args of [
    ['--json', '--json'], ['--json', '--unknown'], ['--json', '--expect-commit'],
    ['--expect-commit', '--json'], ['--expect-projects', '--json'],
    ['--json', '--expect-manifest'], ['--json', '--expect-commit', 'CANARY_NOT_A_REVISION'],
    ['--json', '--explain', '--explain'],
  ]) invalid(invoke('check', report, ...args));
  invalid(invoke('check', '--json'));
  invalid(invoke('check', '--json', report));
});

test('JSON invalid expectations never expose partial comparison results', () => {
  const value = fixture();
  for (const args of [
    ['--expect-projects', file([])], ['--expect-projects', file(['a', 'a'])],
    ['--expect-manifest', file({ 'CANARY_MANIFEST': true })],
    ['--expect-projects', join(directory, 'CANARY_NO_PROJECT_FILE.json')],
  ]) invalid(check(value, '--expect-commit', revision, ...args));
});

test('JSON output is deterministic and leaves input bytes unchanged', () => {
  const report = file(fixture());
  const before = readFileSync(report);
  const first = invoke('check', report, '--json', '--explain');
  const second = invoke('check', report, '--json', '--explain');
  jsonResult(first, 0);
  jsonResult(second, 0);
  assert.equal(first.stdout, second.stdout);
  assert.deepEqual(readFileSync(report), before);
});

test('JSON is opt-in for check and other commands retain existing errors', () => {
  const result = invoke('validate', file(fixture().manifest), '--json');
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /No verified result was produced/);
});
