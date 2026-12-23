#!/usr/bin/env node
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { validateManifest, manifestDigest } from './manifest.js';
import { evaluate, validateRunEvidence } from './reducer.js';
import { renderHtml } from './html.js';
import { writeAtomic } from './serialization.js';
import { formatExplanation } from './diagnostics.js';
import { initializeDemo, InitError } from './init.js';
import type { ReportEnvelope } from './types.js';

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
export function main(args: string[]): number {
  const [command,input,output] = args;
  if (command === '--help' || command === '-h' || args.length === 0) {
    process.stdout.write('FlowProof\n  flowproof-contracts init --demo [new-directory]\n  flowproof-contracts validate <manifest.json>\n  flowproof-contracts check <report.json> [--explain]\n  flowproof-contracts render <report.json> <output.html>\nExit: 0 valid/verified or demo created, 1 unmet contract, 2 invalid input. Offline check does not prove freshness.\n');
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
    if (command === 'check' && (args.length === 2 || (args.length === 3 && output === '--explain'))) {
      const { result } = loadEnvelope(input);
      process.stdout.write('FlowProof: '+result.summary.verified+'/'+result.summary.defined+' declared scenario(s) verified; gate '+(result.passed?'passed':'failed')+'.\n');
      if (output === '--explain') process.stdout.write(formatExplanation(result));
      return result.passed ? 0 : 1;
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
    if (error instanceof InitError) {
      process.stderr.write('FlowProof: ' + (INIT_MESSAGES[error.code] ?? 'Demo initialization failed.') + '\n');
      return 2;
    }
    process.stderr.write('FlowProof: invalid or unreadable input/output. No verified result was produced.\n');
    return 2;
  }
}
process.exitCode = main(process.argv.slice(2));
