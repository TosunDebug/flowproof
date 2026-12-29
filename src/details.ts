import type { ObligationReport, Report } from './types.js';

const SCENARIO_LIMIT = 25;
const OBLIGATION_LIMIT = 20;

/** Explicit opt-in output. Never includes error messages or raw recorded payloads. */
export function structuredDetails(report: Report) {
  const obligations = (items: ObligationReport[]) =>
    items.slice(0, OBLIGATION_LIMIT).map(({ id, status }) => ({ id, status }));
  return {
    scenarios: report.scenarios.slice(0, SCENARIO_LIMIT).map(row => ({
      flowId: row.flowId, scenarioId: row.scenarioId, project: row.project,
      status: row.status, issues: row.issues, flaky: row.flaky,
      assertions: obligations(row.assertions),
      assertionsOmitted: Math.max(0, row.assertions.length - OBLIGATION_LIMIT),
      steps: obligations(row.steps), stepsOmitted: Math.max(0, row.steps.length - OBLIGATION_LIMIT),
    })),
    scenariosOmitted: Math.max(0, report.scenarios.length - SCENARIO_LIMIT),
  };
}
