import { mkdirSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { RunEvidence } from './types.js';
const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
export function canonicalRun(run: RunEvidence): RunEvidence {
  return {
    ...run,
    projects: [...run.projects].sort(),
    issues: [...run.issues].sort(),
    attempts: run.attempts.map(a => ({
      ...a,
      sessions: a.sessions.map(s => ({
        ...s, issues: [...s.issues].sort(),
        steps: [...s.steps].sort((a,b)=>compare(a.id,b.id)),
        assertions: [...s.assertions].sort((a,b)=>compare(a.id,b.id)),
      })).sort((a,b)=>compare(a.flowId+':'+a.scenarioId,b.flowId+':'+b.scenarioId)),
    })).sort((a,b)=>compare(a.project,b.project) || compare(a.testId,b.testId) || a.repeatEachIndex-b.repeatEachIndex || a.retry-b.retry),
  };
}
export function writeAtomic(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temp, content, { encoding:'utf8', flag:'wx' });
    renameSync(temp, path);
  } finally {
    try { unlinkSync(temp); } catch { /* Temp has usually been renamed. */ }
  }
}
