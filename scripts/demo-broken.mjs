import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const output=resolve('.tmp/demo-broken-report');
const result=spawnSync(process.execPath,['node_modules/playwright/cli.js','test','-c','examples/crud/playwright.config.ts','--grep','saves and persists'],{
 cwd:process.cwd(),encoding:'utf8',env:{...process.env,FLOWPROOF_DEMO_SINGLE:'1',FLOWPROOF_BROWSER:'chromium',FLOWPROOF_FAULT:'lost-save',FLOWPROOF_DEMO_PORT:'4184',FLOWPROOF_REPORT_DIR:output}
});
process.stdout.write(result.stdout??'');process.stderr.write(result.stderr??'');
const report=JSON.parse(readFileSync(resolve(output,'report.json'),'utf8'));
const scenario=report.result.scenarios.find(s=>s.flowId==='record-save'&&s.scenarioId==='happy');
if(result.status===0||!scenario||scenario.status!=='failed'||scenario.assertions.find(a=>a.id==='persisted')?.status!=='failed'){
 throw new Error('The broken fixture did not fail its persistence contract as expected');
}
process.stdout.write('Expected failure confirmed: success toast did not hide lost persistence. This verification wrapper exits 0.\n');
