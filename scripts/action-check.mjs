import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const cli=fileURLToPath(new URL('../dist/cli.js',import.meta.url));
const input=process.env.FLOWPROOF_INPUT_REPORT;
if(!input){process.stderr.write('FlowProof: report input required.\n');process.exit(2);}
const report=resolve(process.env.GITHUB_WORKSPACE??process.cwd(),input);
const result=spawnSync(process.execPath,[cli,'check',report],{stdio:'inherit'});
process.exitCode=result.status??2;
