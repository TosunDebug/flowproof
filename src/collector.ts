import type { TestCase, TestResult, TestStep } from '@playwright/test/reporter';
import type { EvidenceStatus, IssueCode, SessionEvidence, TestAttempt } from './types.js';

const RUN = /^fp:v1:run:([a-f0-9]{64}):([A-Za-z][A-Za-z0-9_-]{0,63}):([A-Za-z][A-Za-z0-9_-]{0,63})$/;
const OBLIGATION = /^fp:v1:(step|assert):([A-Za-z][A-Za-z0-9_-]{0,63})$/;
function descendants(step: TestStep): TestStep[] {
  return step.steps.flatMap(child => [child, ...descendants(child)]);
}
function skipped(step: TestStep): boolean {
  return step.annotations?.some(a => a.type === 'skip') ?? false;
}
function evidenceStatus(step: TestStep, ended: WeakSet<TestStep>): EvidenceStatus {
  if (step.error || descendants(step).some(s => s.error)) return 'failed';
  if (!ended.has(step) || skipped(step) || descendants(step).some(s => !ended.has(s) || skipped(s))) return 'incomplete';
  return 'passed';
}
export function collectAttempt(test: TestCase, result: TestResult, ended: WeakSet<TestStep>, digest: string, issues: IssueCode[]): TestAttempt {
  const sessions: SessionEvidence[] = [];
  const visit = (step: TestStep, inSession: boolean): void => {
    if (step.title.startsWith('fp:v1:run:')) {
      const match = RUN.exec(step.title);
      if (!match) { issues.push('malformed_step'); return; }
      if (inSession) issues.push('duplicate_session');
      if (match[1] !== digest) issues.push('manifest_mismatch');
      const session: SessionEvidence = { flowId: match[2]!, scenarioId: match[3]!, complete: evidenceStatus(step, ended) === 'passed', steps: [], assertions: [], issues: [] };
      if (!session.complete) session.issues.push('incomplete_session');
      const walk = (child: TestStep, insideObligation: boolean): void => {
        const m = OBLIGATION.exec(child.title);
        if (child.title.startsWith('fp:v1:run:')) { session.issues.push('duplicate_session'); return; }
        if (child.title.startsWith('fp:v1:') && !m) session.issues.push('malformed_step');
        if (m) {
          if (insideObligation) session.issues.push('malformed_step');
          const status = evidenceStatus(child, ended);
          if (m[1] === 'step') session.steps.push({ id: m[2]!, status });
          else {
            const expectations = descendants(child).filter(s => s.category === 'expect');
            const expectCount = expectations.filter(s => ended.has(s) && !skipped(s)).length;
            const assertionStatus: EvidenceStatus = expectations.some(s => s.error) ? 'failed' : (expectCount === 0 ? 'incomplete' : status);
            session.assertions.push({ id: m[2]!, status: assertionStatus, expectCount });
            if (expectCount === 0) session.issues.push('no_expectation');
          }
        }
        for (const nested of child.steps) walk(nested, insideObligation || Boolean(m));
      };
      for (const child of step.steps) walk(child, false);
      sessions.push(session);
      return;
    }
    if (step.title.startsWith('fp:v1:')) issues.push('malformed_step');
    for (const child of step.steps) visit(child, inSession);
  };
  for (const step of result.steps) visit(step, false);
  return {
    testId: test.id, project: test.parent.project()?.name ?? '',
    retry: result.retry, repeatEachIndex: test.repeatEachIndex,
    status: result.status, expectedStatus: test.expectedStatus,
    hasErrors: result.errors.length > 0, sessions,
  };
}
