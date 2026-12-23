import { manifestDigest, validateManifest, validateRunEvidence } from './manifest.js';
import type {
  AssertionEvidence, IssueCode, Manifest, ObligationReport, ObligationStatus, Report,
  ReportSummary, RunEvidence, ScenarioDefinition, ScenarioReport, SessionEvidence,
  StepEvidence, TestAttempt, TestReference,
} from './types.js';

const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
const key = (...parts: Array<string | number>): string => JSON.stringify(parts);
const sortedIssues = (issues: Iterable<IssueCode>): IssueCode[] =>
  [...new Set(issues)].sort(compare);
const scenarioKey = (flowId: string, scenarioId: string): string => key(flowId, scenarioId);

interface Trial {
  project: string;
  attempts: TestAttempt[];
  latest: TestAttempt;
  latestRecords: TestAttempt[];
  issues: Set<IssueCode>;
  flaky: boolean;
}

function reference(attempt: TestAttempt): TestReference {
  const { project, testId, retry, repeatEachIndex, status, expectedStatus, hasErrors } = attempt;
  return { project, testId, retry, repeatEachIndex, status, expectedStatus, hasErrors };
}

function compareReferences(a: TestReference, b: TestReference): number {
  return compare(a.project, b.project) || compare(a.testId, b.testId) ||
    a.repeatEachIndex - b.repeatEachIndex || a.retry - b.retry ||
    compare(a.status, b.status) || compare(a.expectedStatus, b.expectedStatus) ||
    Number(a.hasErrors) - Number(b.hasErrors);
}

function trials(run: RunEvidence): Trial[] {
  const grouped = new Map<string, TestAttempt[]>();
  for (const attempt of run.attempts) {
    const id = key(attempt.project, attempt.testId, attempt.repeatEachIndex);
    const existing = grouped.get(id) ?? [];
    existing.push(attempt);
    grouped.set(id, existing);
  }
  return [...grouped.entries()].sort(([a], [b]) => compare(a, b)).map(([, records]) => {
    records.sort((a, b) => a.retry - b.retry || compare(JSON.stringify(a), JSON.stringify(b)));
    const latest = records[records.length - 1]!;
    const retries = [...new Set(records.map(attempt => attempt.retry))].sort((a, b) => a - b);
    const issues = new Set<IssueCode>();
    if (retries.length !== records.length) issues.add('duplicate_attempt');
    if (retries.some((retry, index) => retry !== index)) issues.add('retry_gap');
    if (!run.projects.includes(latest.project)) issues.add('unknown_project');
    return {
      project: latest.project,
      attempts: records,
      latest,
      latestRecords: records.filter(attempt => attempt.retry === latest.retry),
      issues,
      flaky: latest.retry > 0,
    };
  });
}

interface ScenarioTrial {
  assertions: Map<string, ObligationReport>;
  steps: Map<string, ObligationReport>;
  issues: Set<IssueCode>;
  executed: boolean;
  hardFailure: boolean;
  incomplete: boolean;
}

function obligations(ids: readonly string[], records: readonly StepEvidence[],
  assertion: boolean, issues: Set<IssueCode>): Map<string, ObligationReport> {
  const allowed = new Set(ids);
  for (const record of records)
    if (!allowed.has(record.id)) issues.add(assertion ? 'unknown_assertion' : 'unknown_step');
  const result = new Map<string, ObligationReport>();
  for (const id of ids) {
    const matching = records.filter(record => record.id === id);
    let status: ObligationStatus = 'verified';
    if (matching.length === 0) {
      status = 'not_run';
      issues.add(assertion ? 'missing_assertion' : 'missing_step');
    } else if (matching.length > 1) {
      status = 'failed';
      issues.add(assertion ? 'duplicate_assertion' : 'duplicate_step');
    } else {
      const record = matching[0]!;
      if (record.status === 'failed') {
        status = 'failed';
        issues.add(assertion ? 'assertion_failed' : 'step_failed');
      } else if (record.status === 'incomplete') {
        status = 'not_run';
        issues.add(assertion ? 'incomplete_assertion' : 'incomplete_step');
      } else if (assertion && (record as AssertionEvidence).expectCount < 1) {
        status = 'failed';
        issues.add('no_expectation');
      }
    }
    result.set(id, { id, status, defined: true, executed: matching.length > 0 });
  }
  return result;
}

const STRUCTURAL_CODES = new Set<IssueCode>([
  'reporter_error', 'global_error', 'unsupported_sharding', 'unsupported_merge',
  'invalid_metadata', 'malformed_step', 'manifest_mismatch', 'unknown_flow',
  'unknown_scenario', 'unknown_assertion', 'unknown_step', 'duplicate_session',
  'duplicate_assertion', 'duplicate_step', 'duplicate_attempt', 'retry_gap',
  'unknown_project', 'invalid_manifest', 'invalid_evidence',
]);
const INCOMPLETE_CODES = new Set<IssueCode>([
  'missing_assertion', 'missing_step', 'missing_scenario',
  'incomplete_session', 'incomplete_assertion', 'incomplete_step',
]);

function evaluateTrial(trial: Trial, flowId: string, scenario: ScenarioDefinition,
  failOnFlaky: boolean): ScenarioTrial {
  const issues = new Set<IssueCode>(trial.issues);
  if (trial.flaky && failOnFlaky) issues.add('flaky_test');
  const final = trial.latest;
  if (final.status !== 'passed' && final.status !== 'skipped') issues.add('failed_test');
  if (final.hasErrors) issues.add('failed_test');
  if (final.expectedStatus !== 'passed' && final.status !== 'skipped')
    issues.add('unexpected_test_status');
  const matching = final.sessions.filter(session =>
    session.flowId === flowId && session.scenarioId === scenario.id);
  if (matching.length > 1) issues.add('duplicate_session');
  if (matching.length === 0) issues.add('missing_scenario');

  // Repeated sessions are invalid. Keeping each one separate prevents an A/B union.
  const sessions: Array<SessionEvidence | undefined> = matching.length ? matching : [undefined];
  const perSession = sessions.map(session => {
    if (session) {
      for (const issue of session.issues) issues.add(issue);
      if (!session.complete) issues.add('incomplete_session');
    }
    return {
      assertions: obligations(scenario.requiredAssertions, session?.assertions ?? [], true, issues),
      steps: obligations(scenario.requiredSteps ?? [], session?.steps ?? [], false, issues),
    };
  });
  const assertions = aggregateObligations(scenario.requiredAssertions, perSession.map(s => s.assertions));
  const steps = aggregateObligations(scenario.requiredSteps ?? [], perSession.map(s => s.steps));
  const hardFailure = [...issues].some(issue => !INCOMPLETE_CODES.has(issue));
  const incomplete = final.status === 'skipped' || matching.length === 0 ||
    matching.some(session => !session.complete) ||
    [...assertions.values(), ...steps.values()].some(item => item.status !== 'verified');
  return {
    assertions, steps, issues, executed: matching.length > 0,
    hardFailure, incomplete,
  };
}

function aggregateObligations(ids: readonly string[], groups: ReadonlyMap<string, ObligationReport>[]): Map<string, ObligationReport> {
  return new Map(ids.map(id => {
    const values = groups.map(group => group.get(id)!);
    const status: ObligationStatus = values.some(value => value.status === 'failed') ? 'failed'
      : values.length === 0 || values.some(value => value.status === 'not_run') ? 'not_run' : 'verified';
    return [id, { id, status, defined: true, executed: values.some(value => value.executed) }];
  }));
}

function mappedTo(trial: Trial, flowId: string, scenarioId: string): boolean {
  // Earlier attempts establish association only. Their proofs never satisfy the latest attempt.
  return trial.attempts.some(attempt => attempt.sessions.some(session =>
    session.flowId === flowId && session.scenarioId === scenarioId));
}

function scenarioRow(project: string, flowId: string, scenario: ScenarioDefinition,
  relevant: Trial[], failOnFlaky: boolean): ScenarioReport {
  const testReferences = relevant.flatMap(trial => trial.latestRecords.map(reference))
    .sort(compareReferences);
  if (scenario.notApplicable !== undefined) {
    const executed = relevant.length > 0;
    return {
      project, flowId, scenarioId: scenario.id,
      status: executed ? 'failed' : 'not_applicable',
      defined: true, executed, flaky: relevant.some(trial => trial.flaky),
      assertions: [], steps: [], tests: testReferences,
      issues: executed ? ['not_applicable_executed'] : [],
      notApplicable: scenario.notApplicable,
    };
  }
  if (relevant.length === 0) {
    return {
      project, flowId, scenarioId: scenario.id, status: 'not_run',
      defined: true, executed: false, flaky: false,
      assertions: scenario.requiredAssertions.map(id => ({ id, status: 'not_run', defined: true, executed: false })),
      steps: (scenario.requiredSteps ?? []).map(id => ({ id, status: 'not_run', defined: true, executed: false })),
      tests: [], issues: ['missing_scenario'],
    };
  }
  const evaluated = relevant.map(trial => evaluateTrial(trial, flowId, scenario, failOnFlaky));
  const issues = sortedIssues(evaluated.flatMap(item => [...item.issues]));
  return {
    project, flowId, scenarioId: scenario.id,
    status: evaluated.some(item => item.hardFailure) ? 'failed'
      : evaluated.some(item => item.incomplete) ? 'not_run' : 'verified',
    defined: true, executed: evaluated.some(item => item.executed),
    flaky: relevant.some(trial => trial.flaky),
    assertions: [...aggregateObligations(scenario.requiredAssertions, evaluated.map(item => item.assertions)).values()],
    steps: [...aggregateObligations(scenario.requiredSteps ?? [], evaluated.map(item => item.steps)).values()],
    tests: testReferences, issues,
  };
}

/** Reduce current-run evidence conservatively. No histories or input objects are mutated. */
export function evaluate(manifestInput: unknown, runInput: unknown): Report {
  const manifest: Manifest = validateManifest(manifestInput);
  const run = validateRunEvidence(runInput);
  const allTrials = trials(run);
  const issues = new Set<IssueCode>(run.issues);
  const knownFlows = new Set(manifest.flows.map(flow => flow.id));
  const scenarioDefinitions = new Map(manifest.flows.flatMap(flow =>
    flow.scenarios.map(scenario => [scenarioKey(flow.id, scenario.id), scenario] as const)));
  const knownScenarios = new Set(scenarioDefinitions.keys());
  if (run.status !== 'passed') issues.add('run_failed');
  if (run.attempts.length === 0) issues.add('empty_run');
  const unmappedTests: TestReference[] = [];
  const unknownRows = new Map<string, { project: string; flowId: string; scenarioId: string; trials: Set<Trial>; issues: Set<IssueCode> }>();

  for (const trial of allTrials) {
    for (const issue of trial.issues) issues.add(issue);
    const hasKnownMapping = trial.attempts.some(attempt => attempt.sessions.some(session =>
      knownScenarios.has(scenarioKey(session.flowId, session.scenarioId))));
    if (!hasKnownMapping || !run.projects.includes(trial.project)) {
      issues.add('unmapped_test');
      unmappedTests.push(...trial.latestRecords.map(reference));
    }
    for (const attempt of trial.attempts) {
      const sessionIds = attempt.sessions.map(session => scenarioKey(session.flowId, session.scenarioId));
      if (new Set(sessionIds).size !== sessionIds.length) trial.issues.add('duplicate_session');
      for (const session of attempt.sessions) {
        const definition = scenarioDefinitions.get(scenarioKey(session.flowId, session.scenarioId));
        if (definition) {
          if (session.assertions.some(item => !definition.requiredAssertions.includes(item.id)))
            trial.issues.add('unknown_assertion');
          if (session.steps.some(item => !(definition.requiredSteps ?? []).includes(item.id)))
            trial.issues.add('unknown_step');
          if (new Set(session.assertions.map(item => item.id)).size !== session.assertions.length)
            trial.issues.add('duplicate_assertion');
          if (new Set(session.steps.map(item => item.id)).size !== session.steps.length)
            trial.issues.add('duplicate_step');
        }
        for (const issue of session.issues)
          if (STRUCTURAL_CODES.has(issue)) trial.issues.add(issue);
        const unknown = new Set<IssueCode>();
        if (!run.projects.includes(attempt.project)) unknown.add('unknown_project');
        if (!knownFlows.has(session.flowId)) unknown.add('unknown_flow');
        else if (!knownScenarios.has(scenarioKey(session.flowId, session.scenarioId)))
          unknown.add('unknown_scenario');
        if (unknown.size === 0) continue;
        for (const issue of unknown) issues.add(issue);
        const id = key(attempt.project, session.flowId, session.scenarioId);
        const row = unknownRows.get(id) ?? {
          project: attempt.project, flowId: session.flowId, scenarioId: session.scenarioId,
          trials: new Set<Trial>(), issues: new Set<IssueCode>(),
        };
        row.trials.add(trial);
        for (const issue of unknown) row.issues.add(issue);
        unknownRows.set(id, row);
      }
    }
  }

  for (const trial of allTrials)
    for (const issue of trial.issues) issues.add(issue);
  const scenarios: ScenarioReport[] = [];
  for (const project of run.projects)
    for (const flow of manifest.flows)
      for (const scenario of flow.scenarios)
        scenarios.push(scenarioRow(project, flow.id, scenario, allTrials.filter(trial =>
          trial.project === project && mappedTo(trial, flow.id, scenario.id)), run.failOnFlaky !== false));
  for (const row of unknownRows.values()) {
    scenarios.push({
      project: row.project, flowId: row.flowId, scenarioId: row.scenarioId,
      status: 'unspecified', defined: false, executed: true,
      flaky: [...row.trials].some(trial => trial.flaky), assertions: [], steps: [],
      tests: [...row.trials].flatMap(trial => trial.latestRecords.map(reference)).sort(compareReferences),
      issues: sortedIssues(row.issues),
    });
  }
  scenarios.sort((a, b) => compare(a.project, b.project) ||
    compare(a.flowId, b.flowId) || compare(a.scenarioId, b.scenarioId));
  for (const scenario of scenarios)
    for (const issue of scenario.issues) issues.add(issue);
  const summary: ReportSummary = {
    total: scenarios.length,
    defined: scenarios.filter(row => row.defined).length,
    executed: scenarios.filter(row => row.executed).length,
    verified: scenarios.filter(row => row.status === 'verified').length,
    failed: scenarios.filter(row => row.status === 'failed').length,
    notRun: scenarios.filter(row => row.status === 'not_run').length,
    notApplicable: scenarios.filter(row => row.status === 'not_applicable').length,
    unspecified: scenarios.filter(row => row.status === 'unspecified').length,
  };
  return {
    schemaVersion: 1,
    manifestDigest: manifestDigest(manifest),
    passed: issues.size === 0 && summary.verified > 0 &&
      scenarios.every(row => row.status === 'verified' || row.status === 'not_applicable'),
    summary, scenarios, issues: sortedIssues(issues),
    unmappedTests: unmappedTests.sort(compareReferences),
  };
}

export { validateRunEvidence } from './manifest.js';
