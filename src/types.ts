/** Public, JSON-compatible contracts. Identifiers must not contain sensitive data. */
export type TestStatus = 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';
export type RunStatus = 'passed' | 'failed' | 'timedout' | 'interrupted';
export type EvidenceStatus = 'passed' | 'failed' | 'incomplete';
export type ScenarioStatus = 'verified' | 'failed' | 'not_run' | 'not_applicable' | 'unspecified';
export type ObligationStatus = 'verified' | 'failed' | 'not_run';

export const ISSUE_CODES = [
  'reporter_error', 'global_error', 'unsupported_sharding', 'unsupported_merge',
  'invalid_metadata', 'malformed_step', 'manifest_mismatch', 'unknown_flow',
  'unknown_scenario', 'unknown_assertion', 'unknown_step', 'duplicate_session',
  'duplicate_assertion', 'duplicate_step', 'incomplete_session', 'incomplete_step',
  'incomplete_assertion', 'no_expectation', 'assertion_failed', 'step_failed',
  'pending_work', 'unmapped_test', 'duplicate_attempt', 'retry_gap', 'failed_test',
  'unexpected_test_status', 'flaky_test', 'missing_assertion', 'missing_step',
  'missing_scenario', 'empty_run', 'run_failed', 'unknown_project',
  'not_applicable_executed', 'invalid_manifest', 'invalid_evidence',
] as const;
export type IssueCode = typeof ISSUE_CODES[number];

export interface ScenarioDefinition {
  id: string;
  kind?: string;
  requiredAssertions: string[];
  requiredSteps?: string[];
  notApplicable?: string;
}

export interface FlowDefinition {
  id: string;
  /** Descriptive local pathname; never automatically visited. */
  page?: string;
  scenarios: ScenarioDefinition[];
}

export interface Manifest {
  schemaVersion: 1;
  flows: FlowDefinition[];
}

export interface StepEvidence {
  id: string;
  status: EvidenceStatus;
}

export interface AssertionEvidence extends StepEvidence {
  expectCount: number;
}

export interface SessionEvidence {
  flowId: string;
  scenarioId: string;
  complete: boolean;
  steps: StepEvidence[];
  assertions: AssertionEvidence[];
  issues: IssueCode[];
}

export interface TestAttempt {
  testId: string;
  /** The unnamed default Playwright project is represented by an empty string. */
  project: string;
  retry: number;
  repeatEachIndex: number;
  status: TestStatus;
  expectedStatus: TestStatus;
  hasErrors: boolean;
  sessions: SessionEvidence[];
}

export interface RunEvidence {
  projects: string[];
  attempts: TestAttempt[];
  status: RunStatus;
  issues: IssueCode[];
  failOnFlaky?: boolean;
  /** Optional source revision, not evidence authentication. */
  commit?: string;
}

export interface TestReference {
  project: string;
  testId: string;
  retry: number;
  repeatEachIndex: number;
  status: TestStatus;
  expectedStatus: TestStatus;
  hasErrors: boolean;
}

export interface ObligationReport {
  id: string;
  status: ObligationStatus;
  defined: true;
  executed: boolean;
}

export interface ScenarioReport {
  project: string;
  flowId: string;
  scenarioId: string;
  status: ScenarioStatus;
  defined: boolean;
  executed: boolean;
  flaky: boolean;
  assertions: ObligationReport[];
  steps: ObligationReport[];
  tests: TestReference[];
  issues: IssueCode[];
  /** Included only for author-declared inapplicable scenarios. */
  notApplicable?: string;
}

export interface ReportSummary {
  total: number;
  defined: number;
  executed: number;
  verified: number;
  failed: number;
  notRun: number;
  notApplicable: number;
  unspecified: number;
}

export interface Report {
  schemaVersion: 1;
  manifestDigest: string;
  passed: boolean;
  summary: ReportSummary;
  scenarios: ScenarioReport[];
  issues: IssueCode[];
  unmappedTests: TestReference[];
}

export interface ReportEnvelope {
  schemaVersion: 1;
  manifest: Manifest;
  run: RunEvidence;
  result: Report;
}
