import type { IssueCode, ObligationReport, Report } from './types.js';

const SCENARIO_LIMIT = 25;
const OBLIGATION_LIMIT = 20;
const UNMAPPED_LIMIT = 20;

const HINTS: Record<IssueCode, string> = {
  reporter_error: 'The evidence reporter did not complete normally.',
  global_error: 'The runner reported a global error.',
  unsupported_sharding: 'Run a dedicated unsharded suite; shard evidence is unsupported.',
  unsupported_merge: 'Run a fresh dedicated suite; merged blob evidence is unsupported.',
  invalid_metadata: 'FlowProof metadata is missing or invalid.',
  malformed_step: 'A recorded FlowProof step has an invalid structure.',
  manifest_mismatch: 'Recorded evidence refers to a different manifest.',
  unknown_flow: 'A recorded flow is not declared in the manifest.',
  unknown_scenario: 'A recorded scenario is not declared for its flow.',
  unknown_assertion: 'A recorded assertion is not required by this scenario.',
  unknown_step: 'A recorded step is not required by this scenario.',
  duplicate_session: 'The same flow/scenario session was recorded more than once.',
  duplicate_assertion: 'A required assertion was recorded more than once.',
  duplicate_step: 'A required step was recorded more than once.',
  incomplete_session: 'A flow session did not finish; await flow.run.',
  incomplete_step: 'A named step did not finish; await f.step.',
  incomplete_assertion: 'A named check did not finish; await f.check.',
  no_expectation: 'A named check contained no supported Playwright expectation.',
  assertion_failed: 'A required assertion failed.',
  step_failed: 'A required step failed.',
  pending_work: 'FlowProof work was still pending when the test ended.',
  unmapped_test: 'A test has no valid declared mapping; use a dedicated FlowProof suite.',
  duplicate_attempt: 'Multiple records claim the same test attempt.',
  retry_gap: 'The recorded retry sequence is incomplete.',
  failed_test: 'The final test attempt failed or reported an error.',
  unexpected_test_status: 'An expected failure cannot verify a successful operation.',
  flaky_test: 'A retry was recorded while the fail-on-flaky policy is enabled.',
  missing_assertion: 'Required assertion evidence is missing from the evaluated attempt.',
  missing_step: 'Required step evidence is missing from the evaluated attempt.',
  missing_scenario: 'A required scenario has no complete mapped execution.',
  empty_run: 'No test attempts were recorded.',
  run_failed: 'The overall runner did not pass.',
  unknown_project: 'Evidence contains a project outside the configured project list.',
  not_applicable_executed: 'A scenario declared inapplicable was executed.',
  invalid_manifest: 'The manifest was rejected by validation.',
  invalid_evidence: 'Recorded evidence was rejected by validation.',
};

function label(value: string): string {
  return JSON.stringify(value).replace(/[\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,
    character => '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'));
}

function obligations(kind: 'assertion' | 'step', values: readonly ObligationReport[]): string[] {
  const unmet = values.filter(value => value.status !== 'verified');
  const lines = unmet.slice(0, OBLIGATION_LIMIT)
    .map(value => '    ' + kind + ' ' + label(value.id) + ': ' + value.status);
  if (unmet.length > OBLIGATION_LIMIT)
    lines.push('    ... ' + (unmet.length - OBLIGATION_LIMIT) + ' more ' + kind + '(s); see the full report.');
  return lines;
}

/** Format only validated, recomputed evidence. Raw payloads and failure messages are never printed. */
export function formatExplanation(report: Report): string {
  const summary = report.summary;
  const lines = [
    'Details: failed=' + summary.failed + ', not_run=' + summary.notRun +
      ', not_applicable=' + summary.notApplicable + ', unspecified=' + summary.unspecified + '.',
  ];
  if (report.issues.length) {
    lines.push('Issue codes:');
    for (const code of report.issues) lines.push('  ' + code + ': ' + HINTS[code]);
  } else {
    lines.push('Issue codes: none.');
  }
  const rows = report.scenarios.filter(row => row.status !== 'verified' && row.status !== 'not_applicable');
  if (!rows.length) lines.push('No failing or unrun scenario rows.');
  for (const row of rows.slice(0, SCENARIO_LIMIT)) {
    lines.push('  flow=' + label(row.flowId) + ' scenario=' + label(row.scenarioId) +
      ' project=' + label(row.project) + ' status=' + row.status);
    if (row.issues.length) lines.push('    issues: ' + row.issues.join(', '));
    lines.push(...obligations('assertion', row.assertions), ...obligations('step', row.steps));
  }
  if (rows.length > SCENARIO_LIMIT)
    lines.push('  ... ' + (rows.length - SCENARIO_LIMIT) + ' more scenario row(s); see the full report.');
  const flaky = report.scenarios.filter(row => row.flaky).length;
  if (flaky) lines.push('Flaky scenario rows: ' + flaky + '. Evidence never combines retries.');
  if (report.unmappedTests.length) {
    lines.push('Unmapped tests: ' + report.unmappedTests.length + '.');
    for (const entry of report.unmappedTests.slice(0, UNMAPPED_LIMIT)) {
      lines.push('  test=' + label(entry.testId) + ' project=' + label(entry.project) +
        ' retry=' + entry.retry + ' repeat=' + entry.repeatEachIndex + ' status=' + entry.status);
    }
    if (report.unmappedTests.length > UNMAPPED_LIMIT)
      lines.push('  ... ' + (report.unmappedTests.length - UNMAPPED_LIMIT) + ' more unmapped test(s); see the full report.');
  }
  lines.push('Offline explanation does not prove freshness or origin. Check the report from the same current run.');
  return lines.join('\n') + '\n';
}
