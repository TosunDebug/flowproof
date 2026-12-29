import { spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
const root=resolve(process.env.FLOWPROOF_REGRESSION_DIR??'.tmp/browser-regressions');
mkdirSync(root,{recursive:true});
const cases=[
 {name:'lost-save',mode:'lost-save',expected:201,assertion:'persisted'},
 {name:'http200-business-error',mode:'business-error',expected:200,assertion:'api-business'},
 {name:'stale-ui',mode:'stale-ui',expected:201,assertion:'saved'},
 {name:'same-name-wrong-id',mode:'wrong-id',expected:201,assertion:'persisted'},
 {name:'same-name-missing-id',mode:'missing-id',expected:201,assertion:'persisted'},
 {name:'duplicate-record',mode:'duplicate-record',expected:201,assertion:'persisted'},
 {name:'server-error',mode:'server-error',expected:201,assertion:'api-status'},
 {name:'fixed-persistence',mode:'persistent',expected:201,assertion:null},
];
const receipts=[];
for(const c of cases){
 const output=join(root,c.name);mkdirSync(output,{recursive:true});
 const result=spawnSync(process.execPath,['node_modules/playwright/cli.js','test','-c','examples/crud/playwright.config.ts','--grep','saves and persists','--output',join(output,'test-results')],{
  cwd:process.cwd(),encoding:'utf8',timeout:45000,
  env:{...process.env,FLOWPROOF_DEMO_SINGLE:'1',FLOWPROOF_BROWSER:'chromium',FLOWPROOF_FAULT:c.mode,FLOWPROOF_EXPECT_STATUS:String(c.expected),FLOWPROOF_DEMO_PORT:'4186',FLOWPROOF_REPORT_DIR:output}
 });
 writeFileSync(join(output,'stdout.txt'),result.stdout??'');writeFileSync(join(output,'stderr.txt'),result.stderr??'');
 assert.equal(result.signal,null);assert.equal(result.error,undefined);
 const data=JSON.parse(readFileSync(join(output,'report.json'),'utf8'));
 const row=data.result.scenarios.find(s=>s.flowId==='record-save'&&s.scenarioId==='happy');
 assert.ok(row);assert.equal(row.tests.length,1);
 if(c.assertion){
  assert.equal(result.status,1,result.stderr);assert.equal(data.result.passed,false);
  assert.equal(row.assertions.find(a=>a.id===c.assertion)?.status,'failed',JSON.stringify(row));
  if(c.mode==='business-error')assert.equal(row.assertions.find(a=>a.id==='api-status')?.status,'verified','HTTP200 must pass before the payload assertion rejects ok:false');
 }else{
  assert.equal(result.status,0,result.stderr);assert.equal(data.result.passed,true);assert.equal(row.status,'verified');
 }
 receipts.push({case:c.name,processExit:result.status,reportPassed:data.result.passed,expectedFailedAssertion:c.assertion,verified:row.status});
 process.stdout.write('Verified '+c.name+' (inner exit '+result.status+')\n');
}
writeFileSync(join(root,'receipt.json'),JSON.stringify({expectedRegressionsVerified:true,cases:receipts},null,2)+'\n');
