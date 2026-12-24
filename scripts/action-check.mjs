import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const cli=fileURLToPath(new URL('../dist/cli.js',import.meta.url));
const input=process.env.FLOWPROOF_INPUT_REPORT;
if(!input){process.stderr.write('FlowProof: report input required.\n');process.exit(2);}
const report=resolve(process.env.GITHUB_WORKSPACE??process.cwd(),input);
const args=[cli,'check',report];
const manifest=process.env.FLOWPROOF_EXPECT_MANIFEST;
const commit=process.env.FLOWPROOF_EXPECT_COMMIT;
const projects=process.env.FLOWPROOF_EXPECT_PROJECTS;
if(manifest) args.push('--expect-manifest',resolve(process.env.GITHUB_WORKSPACE??process.cwd(),manifest));
if(commit) args.push('--expect-commit',commit);
if(projects) args.push('--expect-projects',resolve(process.env.GITHUB_WORKSPACE??process.cwd(),projects));
const result=spawnSync(process.execPath,args,{stdio:'inherit'});
process.exitCode=result.status??2;
