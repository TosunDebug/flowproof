import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, linkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const directory = mkdtempSync(join(tmpdir(), 'flowproof-diagnostics-'));
const binary = fileURLToPath(new URL('../../dist/cli.js', import.meta.url));
let sequence = 0;
after(() => rmSync(directory, { recursive: true, force: true }));
function fixture() {
  return {
    schemaVersion: 1,
    manifest: { schemaVersion: 1, flows: [{ id: 'save', scenarios: [{
      id: 'happy', requiredAssertions: ['api', 'persisted'], requiredSteps: ['save', 'reload'],
    }] }] },
    run: { projects: ['chromium'], status: 'passed', issues: [], attempts: [{
      testId: 'test_A', project: 'chromium', retry: 0, repeatEachIndex: 0,
      status: 'passed', expectedStatus: 'passed', hasErrors: false,
      sessions: [{ flowId: 'save', scenarioId: 'happy', complete: true, issues: [],
        steps: [{ id: 'save', status: 'passed' }, { id: 'reload', status: 'passed' }],
        assertions: [{ id: 'api', status: 'passed', expectCount: 1 },
          { id: 'persisted', status: 'passed', expectCount: 1 }],
      }],
    }] },
    result: { passed: false, issues: ['CANARY_STORED_RESULT_MUST_NOT_ECHO'] },
  };
}
function file(data) {
  const path = join(directory, 'report-' + sequence++ + '.json');
  writeFileSync(path, JSON.stringify(data));
  return path;
}
function cli(...args) {
  return spawnSync(process.execPath, [binary, ...args], { encoding: 'utf8', timeout: 15000 });
}
function explain(data) { return cli('check', file(data), '--explain'); }

test('plain check preserves its established output and exit code', () => {
  const result = cli('check', file(fixture()));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'FlowProof: 1/1 declared scenario(s) verified; gate passed.\n');
});
test('explain recomputes a passing report and does not print stored result data', () => {
  const result = explain(fixture());
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /gate passed/);
  assert.match(result.stdout, /No failing or unrun scenario rows/);
  assert.match(result.stdout, /does not prove freshness or origin/);
  assert.ok(!result.stdout.includes('CANARY_'));
});
test('explain identifies missing assertion and step despite a forged stored PASS', () => {
  const data = fixture();
  data.run.attempts[0].sessions[0].assertions.pop();
  data.run.attempts[0].sessions[0].steps.pop();
  data.result = { passed: true, details: 'CANARY_STORED_RESULT_MUST_NOT_ECHO' };
  const result = explain(data);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /missing_assertion/);
  assert.match(result.stdout, /missing_step/);
  assert.match(result.stdout, /persisted.*not_run/);
  assert.match(result.stdout, /reload.*not_run/);
  assert.ok(!result.stdout.includes('CANARY_'));
});
test('explain includes declared scenarios that never ran', () => {
  const data = fixture();
  data.run.attempts = [];
  const result = explain(data);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /empty_run/);
  assert.match(result.stdout, /missing_scenario/);
  assert.match(result.stdout, /flow="save".*scenario="happy".*not_run/);
});
test('explain distinguishes no expectation and a runner-wide failure', () => {
  const data = fixture();
  data.run.attempts[0].sessions[0].assertions[0].expectCount = 0;
  data.run.issues = ['reporter_error'];
  const result = explain(data);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /no_expectation/);
  assert.match(result.stdout, /reporter_error/);
  assert.match(result.stdout, /api.*failed/);
});
test('explain shows run issues even when every scenario obligation passed', () => {
  const data = fixture();
  data.run.status = 'failed';
  const result = explain(data);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /run_failed/);
  assert.match(result.stdout, /gate failed/);
});
test('explain identifies unmapped tests and unspecified flows', () => {
  const data = fixture();
  data.run.attempts.push({
    ...structuredClone(data.run.attempts[0]), testId: 'unmapped_test_A', sessions: [],
  });
  const unknown = structuredClone(data.run.attempts[0]);
  unknown.testId = 'unknown_flow_test';
  unknown.sessions[0].flowId = 'undeclared';
  data.run.attempts.push(unknown);
  const result = explain(data);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /unmapped_test/);
  assert.match(result.stdout, /unknown_flow/);
  assert.match(result.stdout, /unmapped_test_A/);
  assert.match(result.stdout, /flow="undeclared".*unspecified/);
});
test('explain preserves flaky policy and excludes free-text inapplicability reasons', () => {
  const data = fixture();
  const retry = structuredClone(data.run.attempts[0]);
  data.run.attempts[0].status = 'failed';
  retry.retry = 1;
  data.run.attempts.push(retry);
  assert.equal(explain(data).status, 1);
  assert.match(explain(data).stdout, /flaky_test/);
  data.run.failOnFlaky = false;
  data.manifest.flows[0].scenarios.push({
    id: 'unused', requiredAssertions: [], notApplicable: 'CANARY_PRIVATE_REASON',
  });
  const result = explain(data);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Flaky scenario rows: 1/);
  assert.match(result.stdout, /not_applicable=1/);
  assert.ok(!result.stdout.includes('CANARY_'));
});
test('explain escapes terminal controls in validated project names', () => {
  const data = fixture();
  const project = 'browser\u009b31m\u202e';
  data.run.projects = [project];
  data.run.attempts[0].project = project;
  data.run.attempts[0].sessions[0].assertions = [];
  const result = explain(data);
  assert.equal(result.status, 1);
  assert.ok(!/[\u009b\u202e]/u.test(result.stdout));
  assert.ok(result.stdout.includes('\\u009b'));
  assert.ok(result.stdout.includes('\\u202e'));
});
test('explain is deterministic across input ordering', () => {
  const a = fixture();
  a.manifest.flows.push({ id: 'another', scenarios: [{
    id: 'missing', requiredAssertions: ['z', 'a'], requiredSteps: ['second', 'first'],
  }] });
  const b = structuredClone(a);
  b.manifest.flows.reverse();
  b.manifest.flows[0].scenarios[0].requiredAssertions.reverse();
  b.manifest.flows[0].scenarios[0].requiredSteps.reverse();
  const left = explain(a), right = explain(b);
  assert.equal(left.status, 1);
  assert.equal(right.status, 1);
  assert.equal(left.stdout, right.stdout);
});
test('explain bounds scenario and obligation details and reports omissions', () => {
  const data = fixture();
  data.manifest.flows[0].scenarios = Array.from({ length: 60 }, (_, i) => ({
    id: 'scenario' + String(i).padStart(3, '0'),
    requiredAssertions: Array.from({ length: 80 }, (_, n) => 'assertion' + n),
  }));
  data.run.attempts = [];
  const result = explain(data);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /35 more scenario row/);
  assert.match(result.stdout, /60 more assertion/);
  assert.ok(result.stdout.length < 30000);
});
test('malformed evidence and unsupported flags remain generic exit 2 errors', () => {
  const data = fixture();
  data.run.issues = ['CANARY_BAD_ISSUE'];
  const malformed = explain(data);
  assert.equal(malformed.status, 2);
  assert.ok(!(malformed.stdout + malformed.stderr).includes('CANARY_'));
  assert.equal(malformed.stdout, '');
  const path = file(fixture());
  for (const args of [
    ['check', '--explain', path],
    ['check', path, '--explain', '--explain'],
    ['check', path, '--unexpected'],
    ['check', path, '--explain', 'extra'],
  ]) assert.equal(cli(...args).status, 2);
});
test('render refuses identical source and destination without changing evidence bytes', () => {
  const path = file(fixture());
  const original = readFileSync(path);
  const result = cli('render', path, path);
  assert.equal(result.status, 2);
  assert.deepEqual(readFileSync(path), original);
});
test('render refuses a hard-link alias and preserves both names', () => {
  const path = file(fixture());
  const alias = path + '.alias';
  linkSync(path, alias);
  const original = readFileSync(path);
  const result = cli('render', path, alias);
  assert.equal(result.status, 2);
  assert.deepEqual(readFileSync(path), original);
  assert.deepEqual(readFileSync(alias), original);
});
test('render still replaces a different HTML output and preserves source JSON', () => {
  const path = file(fixture());
  const original = readFileSync(path);
  const output = join(directory, 'existing-output.html');
  writeFileSync(output, '<p>old synthetic report</p>');
  const result = cli('render', path, output);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readFileSync(path), original);
  assert.match(readFileSync(output, 'utf8'), /Contract gate passed/);
});
