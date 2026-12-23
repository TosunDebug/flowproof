#!/usr/bin/env node
import { readFileSync, statSync } from 'node:fs';
import { validateManifest, manifestDigest } from './manifest.js';
import { evaluate, validateRunEvidence } from './reducer.js';
import { renderHtml } from './html.js';
import { writeAtomic } from './serialization.js';
import type { ReportEnvelope } from './types.js';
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
export function main(args: string[]): number {
  const [command,input,output] = args;
  if (command === '--help' || command === '-h' || args.length === 0) {
    process.stdout.write('FlowProof\n  flowproof-contracts validate <manifest.json>\n  flowproof-contracts check <report.json>\n  flowproof-contracts render <report.json> <output.html>\nExit: 0 valid/verified, 1 unmet contract, 2 invalid input. Offline check does not prove freshness.\n');
    return 0;
  }
  try {
    if (!input) throw new Error('Missing input');
    if (command === 'validate' && args.length === 2) {
      const manifest = validateManifest(readJson(input));
      process.stdout.write('FlowProof: valid manifest '+manifestDigest(manifest)+'\n');
      return 0;
    }
    if (command === 'check' && args.length === 2) {
      const { result } = loadEnvelope(input);
      process.stdout.write('FlowProof: '+result.summary.verified+'/'+result.summary.defined+' declared scenario(s) verified; gate '+(result.passed?'passed':'failed')+'.\n');
      return result.passed ? 0 : 1;
    }
    if (command === 'render' && output && args.length === 3) {
      const envelope = loadEnvelope(input);
      writeAtomic(output,renderHtml(envelope));
      process.stdout.write('FlowProof: HTML rendered; gate '+(envelope.result.passed?'passed':'failed')+'.\n');
      return envelope.result.passed ? 0 : 1;
    }
    throw new Error('Unknown arguments');
  } catch {
    process.stderr.write('FlowProof: invalid or unreadable input/output. No verified result was produced.\n');
    return 2;
  }
}
process.exitCode = main(process.argv.slice(2));
