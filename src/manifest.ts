import { createHash } from 'node:crypto';
import { ISSUE_CODES } from './types.js';
import type {
  AssertionEvidence, EvidenceStatus, FlowDefinition, IssueCode, Manifest,
  RunEvidence, RunStatus, ScenarioDefinition, SessionEvidence, StepEvidence,
  TestAttempt, TestStatus,
} from './types.js';

const ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const TEST_ID = /^[A-Za-z0-9_-]{1,160}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const TEST_STATUSES = ['passed', 'failed', 'timedOut', 'skipped', 'interrupted'] as const;
const RUN_STATUSES = ['passed', 'failed', 'timedout', 'interrupted'] as const;
const EVIDENCE_STATUSES = ['passed', 'failed', 'incomplete'] as const;
const knownIssues = new Set<string>(ISSUE_CODES);
type RecordValue = Record<string, unknown>;
type ValidationCode = 'invalid_manifest' | 'invalid_evidence';
const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;

/** Errors identify schema locations, never values or unknown user-supplied keys. */
export class ValidationError extends Error {
  readonly code: ValidationCode;
  constructor(code: ValidationCode, path: string, reason: string) {
    super(`${code} at ${path}: ${reason}`);
    this.name = 'ValidationError';
    this.code = code;
  }
}

function reject(code: ValidationCode, path: string, reason: string): never {
  throw new ValidationError(code, path, reason);
}

function record(value: unknown, keys: readonly string[], required: readonly string[],
  code: ValidationCode, path: string): RecordValue {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return reject(code, path, 'expected object');
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null)
    return reject(code, path, 'expected plain object');
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const ownKeys = Reflect.ownKeys(value);
  if (ownKeys.some(key => typeof key !== 'string' || !keys.includes(key)))
    return reject(code, path, 'unknown field');
  if (Object.values(descriptors).some(descriptor => !('value' in descriptor)))
    return reject(code, path, 'accessor fields are unsupported');
  if (required.some(key => !Object.hasOwn(value, key)))
    return reject(code, path, 'required field missing');
  return value as RecordValue;
}

function array(value: unknown, code: ValidationCode, path: string): unknown[] {
  if (!Array.isArray(value) || value.length > 100_000)
    return reject(code, path, 'expected bounded array');
  for (let index = 0; index < value.length; index++) {
    if (!Object.hasOwn(value, index)) return reject(code, path, 'sparse array is unsupported');
  }
  return value;
}

function text(value: unknown, code: ValidationCode, path: string, max = 512,
  allowEmpty = false): string {
  if (typeof value !== 'string' || value.length > max || CONTROL.test(value) ||
      (!allowEmpty && value.trim().length === 0))
    return reject(code, path, 'expected bounded text');
  return value;
}

function identifier(value: unknown, code: ValidationCode, path: string): string {
  if (typeof value !== 'string' || !ID.test(value))
    return reject(code, path, 'expected safe identifier');
  return value;
}

function boolean(value: unknown, code: ValidationCode, path: string): boolean {
  if (typeof value !== 'boolean') return reject(code, path, 'expected boolean');
  return value;
}

function integer(value: unknown, code: ValidationCode, path: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    return reject(code, path, 'expected nonnegative safe integer');
  return value;
}

function enumeration<T extends string>(value: unknown, allowed: readonly T[],
  code: ValidationCode, path: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T))
    return reject(code, path, 'unknown enum value');
  return value as T;
}

function unique(values: readonly string[], code: ValidationCode, path: string): void {
  if (new Set(values).size !== values.length) reject(code, path, 'duplicate identifier');
}

function identifiers(value: unknown, code: ValidationCode, path: string): string[] {
  const ids = array(value, code, path).map((item, index) => identifier(item, code, `${path}[${index}]`));
  unique(ids, code, path);
  return ids.sort(compare);
}

function issueList(value: unknown, path: string): IssueCode[] {
  return [...new Set(array(value, 'invalid_evidence', path).map((issue, index) => {
    if (typeof issue !== 'string' || !knownIssues.has(issue))
      return reject('invalid_evidence', `${path}[${index}]`, 'unknown issue code');
    return issue as IssueCode;
  }))].sort(compare);
}

/** Validate and return a canonical copy; input objects are never modified. */
export function validateManifest(input: unknown): Manifest {
  const code: ValidationCode = 'invalid_manifest';
  const root = record(input, ['schemaVersion', 'flows'], ['schemaVersion', 'flows'], code, '$');
  if (root.schemaVersion !== 1) reject(code, '$.schemaVersion', 'unsupported schema version');
  let applicableCount = 0;
  const flows = array(root.flows, code, '$.flows').map((rawFlow, flowIndex): FlowDefinition => {
    const path = `$.flows[${flowIndex}]`;
    const flow = record(rawFlow, ['id', 'page', 'scenarios'], ['id', 'scenarios'], code, path);
    const id = identifier(flow.id, code, path + '.id');
    let page: string | undefined;
    if (Object.hasOwn(flow, 'page')) {
      page = text(flow.page, code, path + '.page', 512);
      if (!page.startsWith('/') || page.startsWith('//') || /[\\\\?#]/.test(page))
        reject(code, path + '.page', 'expected local pathname without query or fragment');
    }
    const scenarios = array(flow.scenarios, code, path + '.scenarios').map((rawScenario, scenarioIndex): ScenarioDefinition => {
      const scenarioPath = `${path}.scenarios[${scenarioIndex}]`;
      const scenario = record(rawScenario,
        ['id', 'kind', 'requiredAssertions', 'requiredSteps', 'notApplicable'],
        ['id', 'requiredAssertions'], code, scenarioPath);
      const result: ScenarioDefinition = {
        id: identifier(scenario.id, code, scenarioPath + '.id'),
        requiredAssertions: identifiers(scenario.requiredAssertions, code, scenarioPath + '.requiredAssertions'),
        requiredSteps: Object.hasOwn(scenario, 'requiredSteps')
          ? identifiers(scenario.requiredSteps, code, scenarioPath + '.requiredSteps') : [],
      };
      if (Object.hasOwn(scenario, 'kind'))
        result.kind = identifier(scenario.kind, code, scenarioPath + '.kind');
      if (Object.hasOwn(scenario, 'notApplicable')) {
        result.notApplicable = text(scenario.notApplicable, code, scenarioPath + '.notApplicable').trim();
        if (result.requiredAssertions.length || result.requiredSteps!.length)
          reject(code, scenarioPath, 'inapplicable scenario cannot have obligations');
      } else {
        if (result.requiredAssertions.length === 0)
          reject(code, scenarioPath + '.requiredAssertions', 'applicable scenario requires an assertion');
        applicableCount++;
      }
      return result;
    });
    if (scenarios.length === 0) reject(code, path + '.scenarios', 'empty scenario collection');
    unique(scenarios.map(scenario => scenario.id), code, path + '.scenarios');
    scenarios.sort((a, b) => compare(a.id, b.id));
    return page === undefined ? { id, scenarios } : { id, page, scenarios };
  });
  if (flows.length === 0 || applicableCount === 0)
    reject(code, '$.flows', 'manifest requires an applicable scenario');
  unique(flows.map(flow => flow.id), code, '$.flows');
  flows.sort((a, b) => compare(a.id, b.id));
  return { schemaVersion: 1, flows };
}

/** Content identity only; it is not a signature or a proof of authenticity. */
export function manifestDigest(manifest: unknown): string {
  return createHash('sha256').update(JSON.stringify(validateManifest(manifest))).digest('hex');
}

function stepEvidence(input: unknown, path: string, isAssertion: false): StepEvidence;
function stepEvidence(input: unknown, path: string, isAssertion: true): AssertionEvidence;
function stepEvidence(input: unknown, path: string, isAssertion: boolean): StepEvidence | AssertionEvidence {
  const code: ValidationCode = 'invalid_evidence';
  const keys = isAssertion ? ['id', 'status', 'expectCount'] : ['id', 'status'];
  const value = record(input, keys, keys, code, path);
  const result: StepEvidence = {
    id: identifier(value.id, code, path + '.id'),
    status: enumeration<EvidenceStatus>(value.status, EVIDENCE_STATUSES, code, path + '.status'),
  };
  return isAssertion ? {
    ...result, expectCount: integer(value.expectCount, code, path + '.expectCount'),
  } : result;
}

function sessionEvidence(input: unknown, path: string): SessionEvidence {
  const keys = ['flowId', 'scenarioId', 'complete', 'steps', 'assertions', 'issues'];
  const value = record(input, keys, keys, 'invalid_evidence', path);
  return {
    flowId: identifier(value.flowId, 'invalid_evidence', path + '.flowId'),
    scenarioId: identifier(value.scenarioId, 'invalid_evidence', path + '.scenarioId'),
    complete: boolean(value.complete, 'invalid_evidence', path + '.complete'),
    steps: array(value.steps, 'invalid_evidence', path + '.steps')
      .map((item, index) => stepEvidence(item, `${path}.steps[${index}]`, false))
      .sort((a, b) => compare(a.id, b.id) || compare(a.status, b.status)),
    assertions: array(value.assertions, 'invalid_evidence', path + '.assertions')
      .map((item, index) => stepEvidence(item, `${path}.assertions[${index}]`, true))
      .sort((a, b) => compare(a.id, b.id) || compare(a.status, b.status) || a.expectCount - b.expectCount),
    issues: issueList(value.issues, path + '.issues'),
  };
}

/** Canonical project names shared by recorded runs and independent CLI expectations. */
export function validateProjectNames(input: unknown): string[] {
  const code: ValidationCode = 'invalid_evidence';
  const projects = array(input, code, '$.projects').map((project, index) =>
    text(project, code, `$.projects[${index}]`, 128, true));
  if (projects.length === 0) reject(code, '$.projects', 'expected at least one configured project');
  unique(projects, code, '$.projects');
  return projects.sort(compare);
}

/** Validate evidence shape. Semantic failures are retained for evaluate(). */
export function validateRunEvidence(input: unknown): RunEvidence {
  const code: ValidationCode = 'invalid_evidence';
  const root = record(input, ['projects', 'attempts', 'status', 'issues', 'failOnFlaky', 'commit'],
    ['projects', 'attempts', 'status', 'issues'], code, '$');
  const projects = validateProjectNames(root.projects);
  const attempts = array(root.attempts, code, '$.attempts').map((rawAttempt, index): TestAttempt => {
    const path = `$.attempts[${index}]`;
    const keys = ['testId', 'project', 'retry', 'repeatEachIndex', 'status', 'expectedStatus', 'hasErrors', 'sessions'];
    const attempt = record(rawAttempt, keys, keys, code, path);
    if (typeof attempt.testId !== 'string' || !TEST_ID.test(attempt.testId))
      reject(code, path + '.testId', 'expected safe test identifier');
    return {
      testId: attempt.testId,
      project: text(attempt.project, code, path + '.project', 128, true),
      retry: integer(attempt.retry, code, path + '.retry'),
      repeatEachIndex: integer(attempt.repeatEachIndex, code, path + '.repeatEachIndex'),
      status: enumeration<TestStatus>(attempt.status, TEST_STATUSES, code, path + '.status'),
      expectedStatus: enumeration<TestStatus>(attempt.expectedStatus, TEST_STATUSES, code, path + '.expectedStatus'),
      hasErrors: boolean(attempt.hasErrors, code, path + '.hasErrors'),
      sessions: array(attempt.sessions, code, path + '.sessions')
        .map((item, sessionIndex) => sessionEvidence(item, `${path}.sessions[${sessionIndex}]`))
        .sort((a, b) => compare(a.flowId, b.flowId) || compare(a.scenarioId, b.scenarioId) || compare(JSON.stringify(a), JSON.stringify(b))),
    };
  });
  const result: RunEvidence = {
    projects, attempts, status: enumeration<RunStatus>(root.status, RUN_STATUSES, code, '$.status'),
    issues: issueList(root.issues, '$.issues'),
  };
  if (Object.hasOwn(root, 'failOnFlaky'))
    result.failOnFlaky = boolean(root.failOnFlaky, code, '$.failOnFlaky');
  if (Object.hasOwn(root, 'commit')) {
    if (typeof root.commit !== 'string' || !/^[a-fA-F0-9]{7,64}$/.test(root.commit))
      reject(code, '$.commit', 'expected revision identifier');
    result.commit = root.commit.toLowerCase();
  }
  return result;
}
