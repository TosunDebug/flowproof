import { test as base, type TestType, type PlaywrightTestArgs, type PlaywrightTestOptions, type PlaywrightWorkerArgs, type PlaywrightWorkerOptions } from '@playwright/test';
import { manifestDigest, validateManifest } from './manifest.js';
import type { Manifest, ScenarioDefinition } from './types.js';

export interface FlowSession {
  step<T>(id: string, action: () => Promise<T> | T): Promise<T>;
  check<T>(id: string, assertion: () => Promise<T> | T): Promise<T>;
}
export interface FlowFixture {
  run<T>(flowId: string, scenarioId: string, body: (flow: FlowSession) => Promise<T> | T): Promise<T>;
}
type FlowTest = TestType<PlaywrightTestArgs & PlaywrightTestOptions & { flow: FlowFixture }, PlaywrightWorkerArgs & PlaywrightWorkerOptions>;
const ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
function identifier(value: string): void {
  if (typeof value !== 'string' || !ID.test(value)) throw new Error('FlowProof: invalid identifier');
}

/** The callback must contain a real Playwright expect, checked by the reporter. */
export function createFlowTest(input: unknown): FlowTest {
  const manifest: Manifest = validateManifest(input);
  const digest = manifestDigest(manifest);
  return base.extend<{ flow: FlowFixture }>({
    flow: async ({}, use) => {
      let running = false;
      let pending = 0;
      let violated = false;
      let disposed = false;
      const sessions = new Set<string>();
      const validateId = (id: string): void => {
        try { identifier(id); } catch (error) { violated = true; throw error; }
      };
      const fixture: FlowFixture = {
        async run<T>(flowId: string, scenarioId: string, body: (flow: FlowSession) => Promise<T> | T): Promise<T> {
          validateId(flowId); validateId(scenarioId);
          if (disposed || running || sessions.has(flowId + ':' + scenarioId)) {
            violated = true;
            throw new Error('FlowProof: duplicate, nested or closed session');
          }
          sessions.add(flowId + ':' + scenarioId);
          running = true;
          pending++;
          try {
            return await base.step('fp:v1:run:' + digest + ':' + flowId + ':' + scenarioId, async () => {
              const definition: ScenarioDefinition | undefined = manifest.flows.find(f => f.id === flowId)?.scenarios.find(s => s.id === scenarioId);
              if (!definition || definition.notApplicable) throw new Error('FlowProof: unknown or inapplicable scenario');
              let open = true;
              let tasks = 0;
              const seen = new Set<string>();
              const invoke = async <R>(kind: 'step' | 'assert', id: string, callback: () => Promise<R> | R): Promise<R> => {
                validateId(id);
                const allowed = kind === 'assert' ? definition.requiredAssertions : (definition.requiredSteps ?? []);
                if (!open || disposed || !allowed.includes(id) || seen.has(kind + ':' + id)) {
                  violated = true;
                  throw new Error('FlowProof: unknown, duplicate or closed obligation');
                }
                seen.add(kind + ':' + id);
                tasks++; pending++;
                try {
                  return await base.step('fp:v1:' + kind + ':' + id, callback);
                } finally { tasks--; pending--; }
              };
              const session: FlowSession = {
                step: (id, callback) => invoke('step', id, callback),
                check: (id, callback) => invoke('assert', id, callback),
              };
              try {
                return await body(session);
              } finally {
                open = false;
                if (tasks !== 0) {
                  violated = true;
                  throw new Error('FlowProof: unfinished work; await every step and check');
                }
              }
            });
          } finally { running = false; pending--; }
        },
      };
      try { await use(fixture); }
      finally {
        disposed = true;
        if (pending !== 0 || violated) throw new Error('FlowProof: incomplete or invalid fixture lifecycle');
      }
    },
  });
}
