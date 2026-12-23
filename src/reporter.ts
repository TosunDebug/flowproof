import { resolve, join } from 'node:path';
import type { Reporter, FullConfig, Suite, TestCase, TestResult, TestStep, FullResult } from '@playwright/test/reporter';
import { validateManifest, manifestDigest } from './manifest.js';
import { evaluate, validateRunEvidence } from './reducer.js';
import { collectAttempt } from './collector.js';
import { renderHtml } from './html.js';
import { canonicalRun, writeAtomic } from './serialization.js';
import type { IssueCode, Manifest, ReportEnvelope, TestAttempt } from './types.js';

export interface FlowProofReporterOptions { manifest: unknown; outputDir?: string; failOnFlaky?: boolean; }
/** All observer errors are converted into a failing onEnd status. */
export default class FlowProofReporter implements Reporter {
  private manifest: Manifest | undefined;
  private digest = '';
  private readonly ended = new WeakSet<TestStep>();
  private readonly attempts: TestAttempt[] = [];
  private readonly issues: IssueCode[] = [];
  private projects: string[] = [];
  private readonly outputDir: string;
  private readonly failOnFlaky: boolean;
  constructor(options: FlowProofReporterOptions) {
    this.outputDir = resolve(typeof options?.outputDir === 'string' ? options.outputDir : 'flowproof-report');
    this.failOnFlaky = options?.failOnFlaky !== false;
    try {
      if (options?.failOnFlaky !== undefined && typeof options.failOnFlaky !== 'boolean') throw new Error('invalid option');
      this.manifest = validateManifest(options?.manifest);
      this.digest = manifestDigest(this.manifest);
    } catch { this.issues.push('invalid_manifest'); }
  }
  printsToStdio(): boolean { return false; }
  onBegin(config: FullConfig, suite: Suite): void {
    try {
      const fromSuite = suite.suites.map(s=>s.project()?.name).filter((v): v is string=>v !== undefined);
      this.projects = [...new Set(fromSuite.length ? fromSuite : config.projects.map(p=>p.name))];
      if (config.shard) this.issues.push('unsupported_sharding');
      if (process.argv.includes('merge-reports')) this.issues.push('unsupported_merge');
      // Replace old success before execution. Offline consumers cannot infer freshness.
      writeAtomic(join(this.outputDir,'report.json'), JSON.stringify({schemaVersion:1,state:'incomplete'})+'\n');
      writeAtomic(join(this.outputDir,'index.html'), '<!doctype html><title>FlowProof incomplete</title><p>This run has not finished.</p>');
    } catch { this.issues.push('reporter_error'); }
  }
  onStepEnd(_test: TestCase, _result: TestResult, step: TestStep): void {
    this.ended.add(step);
  }
  onTestEnd(test: TestCase, result: TestResult): void {
    try { this.attempts.push(collectAttempt(test,result,this.ended,this.digest,this.issues)); }
    catch { this.issues.push('reporter_error'); }
  }
  onError(): void { this.issues.push('global_error'); }
  async onEnd(result: FullResult): Promise<{ status: FullResult['status'] }> {
    try {
      if (!this.manifest) throw new Error('invalid manifest');
      const raw = {
        projects:this.projects, attempts:this.attempts, status:result.status,
        issues:[...new Set(this.issues)], failOnFlaky:this.failOnFlaky,
        ...(/^[a-f0-9]{40,64}$/i.test(process.env.GITHUB_SHA ?? '') ? { commit:process.env.GITHUB_SHA! } : {}),
      };
      const run = canonicalRun(validateRunEvidence(raw));
      const report = evaluate(this.manifest,run);
      const envelope: ReportEnvelope = {schemaVersion:1,manifest:this.manifest,run,result:report};
      const html = renderHtml(envelope);
      writeAtomic(join(this.outputDir,'index.html'),html);
      writeAtomic(join(this.outputDir,'report.json'),JSON.stringify(envelope,null,2)+'\n');
      process.stdout.write('FlowProof: '+report.summary.verified+'/'+report.summary.defined+' declared scenario(s) verified; gate '+(report.passed?'passed':'failed')+'.\n');
      return { status:report.passed && result.status === 'passed' ? 'passed' : 'failed' };
    } catch {
      try { writeAtomic(join(this.outputDir,'report.json'),JSON.stringify({schemaVersion:1,state:'invalid',issues:['reporter_error']})+'\n'); } catch { /* Runner still fails. */ }
      process.stderr.write('FlowProof: report generation failed; no successful contract result is available.\n');
      return { status:'failed' };
    }
  }
}
