import test from 'node:test';
import assert from 'node:assert/strict';
import { validateManifest, manifestDigest, validateRunEvidence, ValidationError } from '../../dist/manifest.js';
import { evaluate } from '../../dist/reducer.js';

const clone = value => structuredClone(value);
function manifest() {
  return {
    schemaVersion: 1,
    flows: [{ id: 'save', page: '/items', scenarios: [{
      id: 'happy', kind: 'happy_path',
      requiredAssertions: ['ui_success', 'persist_after_reload'],
      requiredSteps: ['open', 'save'],
    }] }],
  };
}
function session(overrides = {}) {
  return {
    flowId: 'save', scenarioId: 'happy', complete: true,
    steps: [{ id: 'open', status: 'passed' }, { id: 'save', status: 'passed' }],
    assertions: [
      { id: 'ui_success', status: 'passed', expectCount: 1 },
      { id: 'persist_after_reload', status: 'passed', expectCount: 1 },
    ],
    issues: [], ...overrides,
  };
}
function attempt(overrides = {}) {
  return {
    testId: 'test_a', project: 'chromium', retry: 0, repeatEachIndex: 0,
    status: 'passed', expectedStatus: 'passed', hasErrors: false,
    sessions: [session()], ...overrides,
  };
}
function run(overrides = {}) {
  return { projects: ['chromium'], attempts: [attempt()], status: 'passed', issues: [], ...overrides };
}
const report = evidence => evaluate(manifest(), evidence);
function rejected(evidence, code) {
  const result = report(evidence);
  assert.equal(result.passed, false);
  if (code) assert.ok(result.issues.includes(code), 'expected safe failure reason');
  return result;
}

test('canonical manifest is copied, deterministic and ordering independent', () => {
  const input = manifest();
  const original = clone(input);
  const canonical = validateManifest(input);
  assert.deepEqual(input, original);
  assert.notEqual(canonical, input);
  const reordered = manifest();
  reordered.flows[0].scenarios[0].requiredSteps.reverse();
  reordered.flows[0].scenarios[0].requiredAssertions.reverse();
  assert.equal(manifestDigest(input), manifestDigest(reordered));
  assert.match(manifestDigest(input), /^[a-f0-9]{64}$/);
  canonical.flows[0].scenarios[0].requiredAssertions.pop();
  assert.deepEqual(input, original);
});

test('manifest requires meaningful applicable obligations', () => {
  const empty = manifest(); empty.flows = [];
  const zero = manifest(); zero.flows[0].scenarios[0].requiredAssertions = [];
  const naOnly = manifest();
  naOnly.flows[0].scenarios = [{ id: 'unused', requiredAssertions: [], notApplicable: 'No update operation exists.' }];
  for (const value of [null, {}, [], empty, zero, naOnly]) {
    assert.throws(() => validateManifest(value), ValidationError);
  }
});

test('manifest rejects unknown keys, duplicate IDs and malformed fields', () => {
  const variants = [];
  for (const edit of [
    m => { m.version = 1; },
    m => { m.schemaVersion = 2; },
    m => { m.flows.push(clone(m.flows[0])); },
    m => { m.flows[0].scenarios.push(clone(m.flows[0].scenarios[0])); },
    m => { m.flows[0].scenarios[0].requiredAssertions.push('ui_success'); },
    m => { m.flows[0].scenarios[0].requiredSteps.push('save'); },
    m => { m.flows[0].id = ''; },
    m => { m.flows[0].id = 'private@example.invalid'; },
    m => { m.flows[0].scenarios[0].requiredAssertions = ['']; },
    m => { m.flows[0].scenarios = []; },
    m => { m.flows[0].scenarios[0].requiredAssertions = 'ui_success'; },
    m => { m.flows[0].scenarios[0].notApplicable = 'Unsupported'; },
    m => { m.flows[0].page = 'https://example.invalid'; },
    m => { m.flows[0].page = '//example.invalid/items'; },
    m => { m.flows[0].page = '/items?token=synthetic'; },
    m => { m.flows[0].page = '/items#private'; },
    m => { m.flows[0].page = '/items\\private'; },
  ]) {
    const candidate = manifest(); edit(candidate); variants.push(candidate);
  }
  for (const value of variants) assert.throws(() => validateManifest(value), ValidationError);
});

test('omitted optional steps canonicalize to an empty set', () => {
  const without = manifest(); delete without.flows[0].scenarios[0].requiredSteps;
  const explicit = clone(without); explicit.flows[0].scenarios[0].requiredSteps = [];
  assert.equal(manifestDigest(without), manifestDigest(explicit));
});

test('schema errors never echo arbitrary values or unknown field names', () => {
  const marker = 'SYNTHETIC_PRIVATE_CANARY';
  const bad = manifest(); bad.flows[0][marker] = marker;
  for (const operation of [
    () => validateManifest(bad),
    () => validateRunEvidence(run({ issues: [marker] })),
    () => validateRunEvidence(run({ commit: marker })),
  ]) {
    assert.throws(operation, error => error instanceof ValidationError && !error.message.includes(marker));
  }
});

test('run schema rejects malformed, unknown and unsafe evidence', () => {
  const variants = [
    {}, null, run({ projects: [] }), run({ projects: ['chromium', 'chromium'] }),
    run({ status: 'green' }), run({ issues: ['custom_error_text'] }),
    run({ failOnFlaky: 'false' }), run({ commit: '/private/path' }),
    run({ attempts: [attempt({ retry: -1 })] }),
    run({ attempts: [attempt({ retry: 0.5 })] }),
    run({ attempts: [attempt({ repeatEachIndex: Number.NaN })] }),
    run({ attempts: [attempt({ testId: '/absolute/private/path' })] }),
    run({ attempts: [attempt({ status: 'timedout' })] }),
    run({ attempts: [attempt({ sessions: [session({ complete: 'yes' })] })] }),
    run({ attempts: [attempt({ sessions: [session({ assertions: [{ id: 'ui_success', status: 'passed', expectCount: -1 }] })] })] }),
  ];
  for (const value of variants) assert.throws(() => validateRunEvidence(value), ValidationError);
});

test('successful evidence verifies one scenario without mutating inputs', () => {
  const m = manifest(); const r = run();
  const before = JSON.stringify({ m, r });
  const result = evaluate(m, r);
  assert.equal(result.passed, true);
  assert.deepEqual(result.summary, { total: 1, defined: 1, executed: 1, verified: 1, failed: 0, notRun: 0, notApplicable: 0, unspecified: 0 });
  assert.equal(result.scenarios[0].status, 'verified');
  assert.equal(result.scenarios[0].assertions.every(item => item.status === 'verified'), true);
  assert.equal(JSON.stringify({ m, r }), before);
});

test('empty run remains not_run instead of vacuous success', () => {
  const result = rejected(run({ attempts: [] }), 'empty_run');
  assert.equal(result.scenarios[0].status, 'not_run');
  assert.equal(result.summary.verified, 0);
});

test('missing assertion remains not_run even when the test passed', () => {
  const s = session(); s.assertions.pop();
  const result = rejected(run({ attempts: [attempt({ sessions: [s] })] }), 'missing_assertion');
  assert.equal(result.scenarios[0].status, 'not_run');
  assert.equal(result.scenarios[0].assertions.find(item => item.id === 'persist_after_reload').status, 'not_run');
});

test('no-op check cannot verify without an executed expectation', () => {
  const s = session(); s.assertions[0].expectCount = 0;
  const result = rejected(run({ attempts: [attempt({ sessions: [s] })] }), 'no_expectation');
  assert.equal(result.scenarios[0].status, 'failed');
});

test('assertion failure cannot be hidden by a passed test status', () => {
  const s = session(); s.assertions[0].status = 'failed';
  const result = rejected(run({ attempts: [attempt({ sessions: [s] })] }), 'assertion_failed');
  assert.equal(result.scenarios[0].status, 'failed');
});

test('soft assertion or teardown errors invalidate otherwise passing evidence', () => {
  const result = rejected(run({ attempts: [attempt({ hasErrors: true })] }), 'failed_test');
  assert.equal(result.scenarios[0].status, 'failed');
});

test('expected failure is not a verified application result', () => {
  for (const status of ['passed', 'failed']) {
    const result = rejected(run({ attempts: [attempt({ status, expectedStatus: 'failed' })] }), 'unexpected_test_status');
    assert.equal(result.scenarios[0].status, 'failed');
  }
});

test('skip, timeout and interruption cannot verify', () => {
  for (const status of ['skipped', 'timedOut', 'interrupted']) {
    const result = rejected(run({ attempts: [attempt({ status })] }));
    assert.notEqual(result.scenarios[0].status, 'verified');
  }
});

test('required preconditions and interactions must complete', () => {
  const missing = session(); missing.steps.pop();
  rejected(run({ attempts: [attempt({ sessions: [missing] })] }), 'missing_step');
  const failed = session(); failed.steps[0].status = 'failed';
  rejected(run({ attempts: [attempt({ sessions: [failed] })] }), 'step_failed');
  const incomplete = session(); incomplete.steps[0].status = 'incomplete';
  rejected(run({ attempts: [attempt({ sessions: [incomplete] })] }), 'incomplete_step');
});

test('incomplete session or assertion cannot verify', () => {
  rejected(run({ attempts: [attempt({ sessions: [session({ complete: false })] })] }), 'incomplete_session');
  const s = session(); s.assertions[0].status = 'incomplete';
  rejected(run({ attempts: [attempt({ sessions: [s] })] }), 'incomplete_assertion');
});

test('unknown flow and scenario are explicitly unspecified', () => {
  for (const replacement of [{ flowId: 'unknown' }, { scenarioId: 'unknown' }]) {
    const result = rejected(run({ attempts: [attempt({ sessions: [session(replacement)] })] }));
    assert.equal(result.summary.unspecified, 1);
    assert.equal(result.summary.verified, 0);
    assert.equal(result.unmappedTests.length, 1);
  }
});

test('unknown assertion and step IDs cannot be silently ignored', () => {
  const unknownAssertion = session();
  unknownAssertion.assertions.push({ id: 'extra', status: 'passed', expectCount: 1 });
  rejected(run({ attempts: [attempt({ sessions: [unknownAssertion] })] }), 'unknown_assertion');
  const unknownStep = session();
  unknownStep.steps.push({ id: 'extra', status: 'passed' });
  rejected(run({ attempts: [attempt({ sessions: [unknownStep] })] }), 'unknown_step');
});

test('duplicate sessions and obligation records fail closed', () => {
  rejected(run({ attempts: [attempt({ sessions: [session(), session()] })] }), 'duplicate_session');
  const duplicatedAssertion = session(); duplicatedAssertion.assertions.push(clone(duplicatedAssertion.assertions[0]));
  rejected(run({ attempts: [attempt({ sessions: [duplicatedAssertion] })] }), 'duplicate_assertion');
  const duplicatedStep = session(); duplicatedStep.steps.push(clone(duplicatedStep.steps[0]));
  rejected(run({ attempts: [attempt({ sessions: [duplicatedStep] })] }), 'duplicate_step');
});

test('separate tests cannot combine complementary assertions', () => {
  const a = session(); a.assertions = [a.assertions[0]];
  const b = session(); b.assertions = [b.assertions[1]];
  const result = rejected(run({ attempts: [
    attempt({ testId: 'test_a', sessions: [a] }),
    attempt({ testId: 'test_b', sessions: [b] }),
  ] }), 'missing_assertion');
  assert.equal(result.summary.verified, 0);
  assert.equal(result.scenarios[0].tests.length, 2);
});

test('retries cannot combine complementary assertions even with flaky allowed', () => {
  const first = session(); first.assertions = [first.assertions[0]];
  const last = session(); last.assertions = [last.assertions[1]];
  const result = rejected(run({ failOnFlaky: false, attempts: [
    attempt({ status: 'failed', sessions: [first] }),
    attempt({ retry: 1, sessions: [last] }),
  ] }), 'missing_assertion');
  assert.equal(result.scenarios[0].flaky, true);
  assert.equal(result.summary.verified, 0);
});

test('latest retry without a session never falls back to older proof', () => {
  const result = rejected(run({ failOnFlaky: false, attempts: [
    attempt({ status: 'failed' }), attempt({ retry: 1, sessions: [] }),
  ] }), 'missing_scenario');
  assert.equal(result.scenarios[0].status, 'not_run');
  assert.equal(result.scenarios[0].tests[0].retry, 1);
});

test('flaky is rejected by default and explicit opt-out retains the flag', () => {
  const attempts = [attempt({ status: 'failed' }), attempt({ retry: 1 })];
  rejected(run({ attempts }), 'flaky_test');
  const allowed = report(run({ attempts, failOnFlaky: false }));
  assert.equal(allowed.passed, true);
  assert.equal(allowed.scenarios[0].flaky, true);
  assert.equal(allowed.scenarios[0].tests[0].retry, 1);
});

test('structural errors in older attempts are never excused as flaky', () => {
  const s = session(); s.assertions.push({ id: 'unknown', status: 'passed', expectCount: 1 });
  rejected(run({ failOnFlaky: false, attempts: [
    attempt({ status: 'failed', sessions: [s] }), attempt({ retry: 1 }),
  ] }), 'unknown_assertion');
  rejected(run({ failOnFlaky: false, attempts: [
    attempt({ status: 'failed', sessions: [session({ issues: ['manifest_mismatch'] })] }),
    attempt({ retry: 1 }),
  ] }), 'manifest_mismatch');
});

test('retry gaps and duplicate attempt records are failures', () => {
  rejected(run({ failOnFlaky: false, attempts: [attempt({ retry: 1 })] }), 'retry_gap');
  rejected(run({ attempts: [attempt(), attempt()] }), 'duplicate_attempt');
  rejected(run({ failOnFlaky: false, attempts: [
    attempt({ status: 'failed' }), attempt({ retry: 2 }),
  ] }), 'retry_gap');
});

test('every configured project needs its own complete scenario', () => {
  const projects = ['chromium', 'firefox'];
  const missing = rejected(run({ projects }), 'missing_scenario');
  assert.equal(missing.summary.verified, 1);
  assert.equal(missing.summary.notRun, 1);
  const complete = report(run({ projects, attempts: [
    attempt(), attempt({ project: 'firefox' }),
  ] }));
  assert.equal(complete.passed, true);
  assert.equal(complete.summary.verified, 2);
});

test('repeatEach trials remain isolated and do not inflate scenario count', () => {
  const result = report(run({ attempts: [attempt(), attempt({ repeatEachIndex: 1 })] }));
  assert.equal(result.passed, true);
  assert.equal(result.summary.verified, 1);
  const missing = session(); missing.assertions.pop();
  const failed = rejected(run({ attempts: [
    attempt(), attempt({ repeatEachIndex: 1, sessions: [missing] }),
  ] }), 'missing_assertion');
  assert.equal(failed.summary.verified, 0);
});

test('unknown project evidence cannot satisfy a configured project', () => {
  const result = rejected(run({ attempts: [attempt({ project: 'unknown' })] }), 'unknown_project');
  assert.equal(result.summary.unspecified, 1);
  assert.equal(result.summary.verified, 0);
});

test('unmapped tests fail even if all manifest scenarios are otherwise verified', () => {
  const result = rejected(run({ attempts: [
    attempt(), attempt({ testId: 'unmapped', sessions: [] }),
  ] }), 'unmapped_test');
  assert.equal(result.summary.verified, 1);
  assert.equal(result.unmappedTests.length, 1);
});

test('inapplicable scenarios require a reason and must not execute', () => {
  const m = manifest();
  m.flows[0].scenarios.push({ id: 'delete', requiredAssertions: [], notApplicable: 'The example has no delete control.' });
  const good = evaluate(m, run());
  assert.equal(good.passed, true);
  assert.equal(good.summary.notApplicable, 1);
  const bad = evaluate(m, run({ attempts: [attempt({ sessions: [
    session(), session({ scenarioId: 'delete', steps: [], assertions: [] }),
  ] })] }));
  assert.equal(bad.passed, false);
  assert.ok(bad.issues.includes('not_applicable_executed'));
});

test('run errors and report pipeline issues override otherwise complete proofs', () => {
  for (const status of ['failed', 'timedout', 'interrupted'])
    rejected(run({ status }), 'run_failed');
  for (const issue of ['reporter_error', 'global_error', 'unsupported_sharding', 'unsupported_merge'])
    rejected(run({ issues: [issue] }), issue);
});

test('unnamed default project and safe source revision are supported', () => {
  const r = run({ projects: [''], attempts: [attempt({ project: '' })], commit: 'ABCDEF0' });
  assert.equal(report(r).passed, true);
  assert.equal(validateRunEvidence(r).commit, 'abcdef0');
});

test('report is deterministic across independent event and obligation order', () => {
  const r = run({ projects: ['firefox', 'chromium'], attempts: [
    attempt({ project: 'firefox', testId: 'test_z' }),
    attempt({ repeatEachIndex: 1 }), attempt(),
  ] });
  const other = clone(r);
  other.projects.reverse(); other.attempts.reverse();
  for (const item of other.attempts) {
    item.sessions.reverse();
    for (const s of item.sessions) { s.steps.reverse(); s.assertions.reverse(); }
  }
  assert.deepEqual(report(r), report(other));
});

test('schema does not execute accessor fields and rejects sparse arrays', () => {
  const getter = { schemaVersion: 1, flows: [] };
  Object.defineProperty(getter, 'flows', { enumerable: true, get() { throw new Error('must not execute'); } });
  assert.throws(() => validateManifest(getter), ValidationError);
  const sparse = manifest(); sparse.flows = Array(1);
  assert.throws(() => validateManifest(sparse), ValidationError);
});
