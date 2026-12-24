import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { evaluate } from '../../dist/reducer.js';

const directory = mkdtempSync(join(tmpdir(), 'flowproof-project-expectations-'));
after(() => rmSync(directory, { recursive: true, force: true }));
const cli = resolve('dist/cli.js');
const action = resolve('scripts/action-check.mjs');
const revision = 'a'.repeat(40);
const manifest = { schemaVersion: 1, flows: [{ id: 'save', scenarios: [
  { id: 'happy', requiredAssertions: ['saved'] },
] }] };
let sequence = 0;
function file(value, name = 'input') {
  const path = join(directory, (++sequence) + '-' + name + '.json');
  writeFileSync(path, JSON.stringify(value));
  return path;
}
function envelope(projects = ['chromium']) {
  const run = {
    projects, status: 'passed', issues: [], commit: revision,
    attempts: projects.map((project, index) => ({
      testId: 'test_' + index, project, retry: 0, repeatEachIndex: 0,
      status: 'passed', expectedStatus: 'passed', hasErrors: false,
      sessions: [{ flowId: 'save', scenarioId: 'happy', complete: true, steps: [],
        assertions: [{ id: 'saved', status: 'passed', expectCount: 1 }], issues: [] }],
    })),
  };
  return { schemaVersion: 1, manifest, run, result: evaluate(manifest, run) };
}
function check(report, ...args) {
  return spawnSync(process.execPath, [cli, 'check', report, ...args],
    { encoding: 'utf8', timeout: 15000 });
}
function expectExit(result, code) {
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  assert.equal(result.status, code, result.stdout + result.stderr);
}
function checkProjects(data, projects, ...args) {
  return check(file(data, 'report'), '--expect-projects', file(projects, 'projects'), ...args);
}
function invokeAction(report, projects, overrides = {}) {
  return spawnSync(process.execPath, [action], {
    encoding: 'utf8', timeout: 15000,
    env: { ...process.env, GITHUB_WORKSPACE: directory,
      FLOWPROOF_INPUT_REPORT: basename(report),
      FLOWPROOF_EXPECT_MANIFEST: '', FLOWPROOF_EXPECT_COMMIT: '',
      FLOWPROOF_EXPECT_PROJECTS: basename(projects), ...overrides },
  });
}

test('no project expectation preserves the existing single-project gate and output', () => {
  const result = check(file(envelope(), 'default-report'));
  expectExit(result, 0);
  assert.equal(result.stdout, 'FlowProof: 1/1 declared scenario(s) verified; gate passed.\n');
  assert.equal(result.stderr, '');
});

test('expected projects match as an order-independent exact set', () => {
  const result = checkProjects(envelope(['firefox', 'chromium']), ['chromium', 'firefox']);
  expectExit(result, 0);
  assert.match(result.stdout, /Expected projects: matched\./);
});

test('independent full project expectation rejects a valid selected subset', () => {
  const report = file(envelope(), 'selected-chromium');
  expectExit(check(report), 0);
  const result = check(report, '--expect-projects',
    file(['chromium', 'firefox', 'webkit'], 'authored-full-projects'), '--explain');
  expectExit(result, 1);
  assert.match(result.stdout, /Expected projects: mismatch\./);
  assert.match(result.stdout, /gate failed/);
});

test('unexpected projects and case differences fail an exact project expectation', () => {
  expectExit(checkProjects(envelope(['chromium', 'firefox']), ['chromium']), 1);
  expectExit(checkProjects(envelope(), ['Chromium']), 1);
  expectExit(checkProjects(envelope(), ['firefox']), 1);
});

test('project expectations retain default, Unicode, spaces and existing name boundaries', () => {
  const projects = ['', 'Mobil tarayıcı', '浏览器 🧪', ' whitespace ', ' ', 'a'.repeat(128),
    'literal $project; [name]'];
  const result = checkProjects(envelope(projects), [...projects].reverse());
  expectExit(result, 0);
  assert.match(result.stdout, /Expected projects: matched\./);
});

test('invalid expected project lists are input errors without echoing supplied values', () => {
  const invalid = [[], {}, { projects: ['chromium'] }, null, 'chromium',
    ['chromium', 'chromium'], [null], [1], [true],
    ['CANARY_DO_NOT_ECHO\n'], ['\u0000'], ['\u007f'], ['a'.repeat(129)]];
  for (const value of invalid) {
    const result = checkProjects(envelope(), value);
    expectExit(result, 2);
    assert.equal(result.stdout, '');
    assert.ok(!result.stderr.includes('CANARY_DO_NOT_ECHO'));
  }
});

test('invalid project option syntax, missing files and oversized files remain input errors', () => {
  const report = file(envelope());
  const projects = file(['chromium']);
  for (const args of [
    ['--expect-projects'],
    ['--expect-projects', '--explain'],
    ['--expect-projects', projects, '--expect-projects', projects],
    ['--expect-project', projects],
    ['--expect-projects', join(directory, 'absent.json')],
  ]) expectExit(check(report, ...args), 2);
  const malformed = file(['chromium']);
  writeFileSync(malformed, '{"unfinished":');
  expectExit(check(report, '--expect-projects', malformed), 2);
  const oversized = file(['chromium']);
  writeFileSync(oversized, ' '.repeat(16 * 1024 * 1024 + 1));
  expectExit(check(report, '--expect-projects', oversized), 2);
});

test('matching projects cannot rescue failed or missing evidence or a forged stored result', () => {
  const data = envelope();
  data.run.attempts[0].sessions[0].assertions = [];
  data.result = { passed: true };
  expectExit(checkProjects(data, ['chromium']), 1);
  const missing = envelope(['chromium', 'firefox']);
  missing.run.attempts = missing.run.attempts.slice(0, 1);
  missing.result = { passed: true };
  expectExit(checkProjects(missing, ['chromium', 'firefox']), 1);
});

test('unknown project evidence fails even when the declared project set matches', () => {
  const data = envelope();
  data.run.attempts[0].project = 'webkit';
  data.result = { passed: true };
  const result = checkProjects(data, ['chromium'], '--explain');
  expectExit(result, 1);
  assert.match(result.stdout, /unknown_project/);
});

test('project, manifest and full revision expectations compose with AND semantics', () => {
  const report = file(envelope());
  const projects = file(['chromium']);
  const contract = file(manifest);
  const args = ['--expect-projects', projects, '--expect-manifest', contract,
    '--expect-commit', revision, '--explain'];
  const result = check(report, ...args);
  expectExit(result, 0);
  assert.match(result.stdout, /Expected manifest: matched\./);
  assert.match(result.stdout, /Expected commit: matched\./);
  assert.match(result.stdout, /Expected projects: matched\./);
  const wrongContract = structuredClone(manifest);
  wrongContract.flows[0].scenarios[0].requiredAssertions = ['different'];
  expectExit(check(report, '--expect-projects', projects, '--expect-manifest', file(wrongContract)), 1);
  expectExit(check(report, '--expect-projects', projects, '--expect-commit', 'b'.repeat(40)), 1);
  expectExit(check(report, '--expect-projects', file(['chromium', 'firefox']),
    '--expect-manifest', contract, '--expect-commit', revision), 1);
});

test('checking project expectations leaves both input files unchanged', () => {
  const report = file(envelope());
  const projects = file(['chromium']);
  const reportBefore = readFileSync(report);
  const projectsBefore = readFileSync(projects);
  expectExit(check(report, '--expect-projects', projects), 0);
  assert.deepEqual(readFileSync(report), reportBefore);
  assert.deepEqual(readFileSync(projects), projectsBefore);
});

test('Action forwards the expected-projects path literally and preserves 0/1/2', () => {
  const report = file(envelope(), 'report literal $ ; boşluk');
  const projects = file(['chromium'], "projects literal $ ; boşluk 'quote'");
  expectExit(invokeAction(report, projects), 0);
  writeFileSync(projects, JSON.stringify(['chromium', 'webkit']));
  expectExit(invokeAction(report, projects), 1);
  writeFileSync(projects, JSON.stringify([]));
  expectExit(invokeAction(report, projects), 2);
});

test('Action combines independent manifest, commit and project inputs', () => {
  const report = file(envelope());
  const projects = file(['chromium']);
  const contract = file(manifest);
  const env = { FLOWPROOF_EXPECT_MANIFEST: basename(contract), FLOWPROOF_EXPECT_COMMIT: revision };
  expectExit(invokeAction(report, projects, env), 0);
  writeFileSync(projects, JSON.stringify(['firefox']));
  expectExit(invokeAction(report, projects, env), 1);
  writeFileSync(projects, JSON.stringify(['chromium']));
  expectExit(invokeAction(report, projects, { ...env, FLOWPROOF_EXPECT_COMMIT: 'c'.repeat(40) }), 1);
});
