#!/usr/bin/env node
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { validateManifest, manifestDigest, validateProjectNames } from './manifest.js';
import { evaluate, validateRunEvidence } from './reducer.js';
import { renderHtml } from './html.js';
import { writeAtomic } from './serialization.js';
import { formatExplanation } from './diagnostics.js';
import { structuredDetails } from './details.js';
import { initializeDemo, InitError } from './init.js';
import type { Report, ReportEnvelope } from './types.js';

const INIT_MESSAGES: Record<string, string> = {
  invalid_directory: 'Choose a valid new demo directory. No existing files were replaced.',
  parent_unavailable: 'The demo parent directory must already exist and be accessible.',
  target_exists: 'The demo target already exists. Choose a new directory; existing files were preserved.',
  write_failed: 'Demo initialization failed. No existing files were replaced.',
  cleanup_incomplete: 'Demo initialization failed and some newly created files remain. Inspect the chosen directory before retrying.',
};
function readJson(path: string): unknown {
  if (statSync(path).size > 16 * 1024 * 1024) throw new Error('Input exceeds 16 MiB');
  return JSON.parse(readFileSync(path,'utf8')) as unknown;
}
function loadEnvelope(path: string): ReportEnvelope {
  const value = readJson(path);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid envelope');
  const raw = value as Record<string,unknown>;
  if (raw.schemaVersion !== 1 || !('manifest' in raw) || !('run' in raw)) throw new Error('Invalid envelope');
  const manifest = validateManifest(raw.manifest);
  const run = validateRunEvidence(raw.run);
  return {schemaVersion:1,manifest,run,result:evaluate(manifest,run)};
}
function rejectSourceOverwrite(input: string, output: string): void {
  let destination;
  try {
    destination = statSync(output, { bigint: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  const source = statSync(input, { bigint: true });
  if (realpathSync(input) === realpathSync(output) ||
      (source.ino !== 0n && source.ino === destination.ino && source.dev === destination.dev))
    throw new Error('Input and output identify the same file');
}
interface CheckOptions {
  explain: boolean;
  json: boolean;
  details: boolean;
  expectedManifest?: string;
  expectedCommit?: string;
  expectedProjects?: string;
}
function parseCheckOptions(flags: string[]): CheckOptions {
  const options: CheckOptions = { explain: false, json: false, details: false };
  const seen = new Set<string>();
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i]!;
    if (seen.has(flag)) throw new Error('Duplicate check option');
    seen.add(flag);
    if (flag === '--explain') {
      options.explain = true;
    } else if (flag === '--json') {
      options.json = true;
    } else if (flag === '--details') {
      options.details = true;
    } else if (flag === '--expect-manifest' || flag === '--expect-commit' || flag === '--expect-projects') {
      const value = flags[++i];
      if (!value || value.startsWith('-')) throw new Error('Missing check option value');
      if (flag === '--expect-manifest') {
        options.expectedManifest = value;
      } else if (flag === '--expect-projects') {
        options.expectedProjects = value;
      } else {
        if (!/^(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})$/.test(value))
          throw new Error('Expected a full revision identifier');
        options.expectedCommit = value.toLowerCase();
      }
    } else {
      throw new Error('Unknown arguments');
    }
  }
  if (options.details && !options.json) throw new Error('Details require JSON mode');
  return options;
}
type MatchStatus = 'not_requested' | 'matched' | 'mismatch';
interface CheckExpectations {
  passed: boolean;
  details: string[];
  statuses: { manifest: MatchStatus; commit: MatchStatus | 'missing'; projects: MatchStatus };
}
/** Compare declared identities only. These checks are not proof of origin or freshness. */
function checkExpectations(envelope: ReportEnvelope, options: CheckOptions): CheckExpectations {
  const details: string[] = [];
  const statuses: CheckExpectations['statuses'] = {
    manifest: 'not_requested', commit: 'not_requested', projects: 'not_requested',
  };
  let passed = true;
  if (options.expectedManifest !== undefined) {
    const expected = manifestDigest(readJson(options.expectedManifest));
    const matches = manifestDigest(envelope.manifest) === expected;
    statuses.manifest = matches ? 'matched' : 'mismatch';
    details.push('Expected manifest: ' + statuses.manifest + '.');
    passed = passed && matches;
  }
  if (options.expectedCommit !== undefined) {
    const actual = envelope.run.commit;
    const matches = actual === options.expectedCommit;
    statuses.commit = matches ? 'matched' : actual === undefined ? 'missing' : 'mismatch';
    details.push('Expected commit: ' + statuses.commit + '.');
    passed = passed && matches;
  }
  if (options.expectedProjects !== undefined) {
    const expected = validateProjectNames(readJson(options.expectedProjects));
    const actual = envelope.run.projects;
    const matches = expected.length === actual.length &&
      expected.every((project, index) => project === actual[index]);
    statuses.projects = matches ? 'matched' : 'mismatch';
    details.push('Expected projects: ' + statuses.projects + '.');
    passed = passed && matches;
  }
  return { passed, details, statuses };
}

/** Emit only validated, recomputed summaries and fixed comparison/error statuses. */
function writeCheckJson(result: Report | null, expectations: CheckExpectations | null,
    explanation: string | null, details = false): 0 | 1 | 2 {
  const exitCode = result && expectations ? (result.passed && expectations.passed ? 0 : 1) : 2;
  const output = {
    schemaVersion: 1,
    kind: 'flowproof-check',
    status: exitCode === 2 ? 'invalid_input' : exitCode === 0 ? 'passed' : 'failed',
    exitCode,
    evidence: result ? { passed: result.passed, summary: result.summary, issues: result.issues } : null,
    expectations: expectations?.statuses ?? null,
    explanation,
    error: exitCode === 2 ? {
      code: 'invalid_input',
      message: 'Invalid or unreadable input/output. No verified result was produced.',
    } : null,
    limitations: { freshnessVerified: false, originVerified: false, browserIdentityVerified: false },
    ...(details ? { details: result ? structuredDetails(result) : null } : {}),
  };
  process.stdout.write(JSON.stringify(output) + '\n');
  return exitCode;
}

export function main(args: string[]): number {
  const [command,input,output] = args;
  const jsonRequested = command === 'check' && args.slice(1).includes('--json');
  if (command === '--help' || command === '-h' || args.length === 0) {
    process.stdout.write('FlowProof\n  flowproof-contracts init --demo [new-directory]\n  flowproof-contracts validate <manifest.json>\n  flowproof-contracts check <report.json> [--json [--details]] [--explain] [--expect-manifest <manifest.json>] [--expect-commit <full-revision>] [--expect-projects <projects.json>]\n  flowproof-contracts render <report.json> <output.html>\nExit: 0 valid/verified or demo created, 1 unmet contract or identity expectation, 2 invalid input. Offline check does not prove freshness.\n');
    return 0;
  }
  try {
    if (command === 'init') {
      if (input !== '--demo' || args.length < 2 || args.length > 3 || output?.startsWith('-'))
        throw new Error('Unknown arguments');
      const created = initializeDemo(output);
      process.stdout.write('FlowProof: created ' + created.files.length + ' synthetic demo files in the new directory. No tests were run.\n');
      process.stdout.write('Install Chromium if needed: npx --no-install playwright install chromium\n');
      if (output === undefined || output === 'flowproof-demo') {
        process.stdout.write('From the consumer root, run the dedicated suite and check its report only if the suite succeeds:\n');
        process.stdout.write('  npm --prefix flowproof-demo test\n');
      } else {
        process.stdout.write('Follow the new README.md to run its dedicated Playwright config, then check its flowproof-report/report.json with --explain only after the suite succeeds.\n');
      }
      return 0;
    }
    if (!input) throw new Error('Missing input');
    if (command === 'validate' && args.length === 2) {
      const manifest = validateManifest(readJson(input));
      process.stdout.write('FlowProof: valid manifest '+manifestDigest(manifest)+'\n');
      return 0;
    }
    if (command === 'check') {
      const options = parseCheckOptions(args.slice(2));
      const envelope = loadEnvelope(input);
      const { result } = envelope;
      const expectations = checkExpectations(envelope, options);
      const passed = result.passed && expectations.passed;
      if (options.json) {
        const explanation = options.explain ?
          (!expectations.passed ? 'Details below evaluate the embedded contract only; an identity expectation failed.\n' : '') +
            formatExplanation(result) : null;
        return writeCheckJson(result, expectations, explanation, options.details);
      }
      process.stdout.write('FlowProof: '+result.summary.verified+'/'+result.summary.defined+' declared scenario(s) verified; gate '+(passed?'passed':'failed')+'.\n');
      if (expectations.details.length) {
        process.stdout.write(expectations.details.join('\n')+'\n');
        process.stdout.write('Identity matching does not prove freshness or origin.\n');
      }
      if (options.explain) {
        if (!expectations.passed) process.stdout.write('Details below evaluate the embedded contract only; an identity expectation failed.\n');
        process.stdout.write(formatExplanation(result));
      }
      return passed ? 0 : 1;
    }
    if (command === 'render' && output && args.length === 3) {
      rejectSourceOverwrite(input, output);
      const envelope = loadEnvelope(input);
      writeAtomic(output,renderHtml(envelope));
      process.stdout.write('FlowProof: HTML rendered; gate '+(envelope.result.passed?'passed':'failed')+'.\n');
      return envelope.result.passed ? 0 : 1;
    }
    throw new Error('Unknown arguments');
  } catch (error) {
    if (jsonRequested) return writeCheckJson(null, null, null, args.includes('--details'));
    if (error instanceof InitError) {
      process.stderr.write('FlowProof: ' + (INIT_MESSAGES[error.code] ?? 'Demo initialization failed.') + '\n');
      return 2;
    }
    process.stderr.write('FlowProof: invalid or unreadable input/output. No verified result was produced.\n');
    return 2;
  }
}
process.exitCode = main(process.argv.slice(2));
