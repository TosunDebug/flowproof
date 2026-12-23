import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateManifest } from '../../dist/manifest.js';
import { evaluate } from '../../dist/reducer.js';
import { canonicalRun } from '../../dist/serialization.js';
import { renderHtml, escapeHtml } from '../../dist/html.js';
const dir=mkdtempSync(join(tmpdir(),'flowproof-reporting-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const manifest=validateManifest({schemaVersion:1,flows:[{id:'save',scenarios:[{id:'happy',requiredAssertions:['saved']}]}]});
const run={projects:['chromium'],status:'passed',issues:[],failOnFlaky:true,attempts:[{
 testId:'testA',project:'chromium',retry:0,repeatEachIndex:0,status:'passed',expectedStatus:'passed',hasErrors:false,
 sessions:[{flowId:'save',scenarioId:'happy',complete:true,steps:[],assertions:[{id:'saved',status:'passed',expectCount:1}],issues:[]}]
}]};
function envelope(r=run){return {schemaVersion:1,manifest,run:r,result:evaluate(manifest,r)};}
function cli(...args){return spawnSync(process.execPath,[resolve('dist/cli.js'),...args],{encoding:'utf8'});}
function file(name,value){const path=join(dir,name);writeFileSync(path,JSON.stringify(value));return path;}
test('CLI accepts a complete actual evidence envelope',()=>{
 const result=cli('check',file('valid.json',envelope()));
 assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/1\/1/);
});
test('CLI recomputes and rejects forged result.passed',()=>{
 const r=structuredClone(run);r.attempts[0].sessions[0].assertions=[];
 const data=envelope(r);data.result={passed:true};
 assert.equal(cli('check',file('forged.json',data)).status,1);
});
test('CLI rejects absent, invalid, incomplete and arbitrary metadata inputs',()=>{
 for(const value of [null,{schemaVersion:1,state:'incomplete'},{schemaVersion:1,manifest,run:{...run,issues:['CANARY_MUST_NOT_ECHO']}}]){
  const result=cli('check',file('bad.json',value));
  assert.equal(result.status,2);assert.ok(!result.stderr.includes('CANARY_MUST_NOT_ECHO'));
 }
 assert.equal(cli('check',join(dir,'absent')).status,2);
});
test('render recomputes the gate and returns failure for incomplete obligations',()=>{
 const r=structuredClone(run);r.attempts[0].sessions[0].assertions=[];
 const out=join(dir,'failed.html');
 assert.equal(cli('render',file('render.json',envelope(r)),out).status,1);
 assert.match(readFileSync(out,'utf8'),/Contract gate failed/);
});
test('HTML escapes author-supplied inapplicability reasons and has restrictive CSP',()=>{
 const m=validateManifest({schemaVersion:1,flows:[{id:'save',scenarios:[{id:'happy',requiredAssertions:['saved']},{id:'not-needed',notApplicable:'<script>alert("synthetic")</script>',requiredAssertions:[]}]}]});
 const html=renderHtml({schemaVersion:1,manifest:m,run,result:evaluate(m,run)});
 assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));
 assert.match(html,/Content-Security-Policy/);assert.ok(!/<script\s+src/i.test(html));
 assert.equal(escapeHtml('<&"\''),'&lt;&amp;&quot;&#39;');
});
test('canonicalRun ordering is independent of localeCompare',()=>{
 const r=structuredClone(run);
 r.attempts[0].sessions[0].assertions=[{id:'i',status:'passed',expectCount:1},{id:'I',status:'passed',expectCount:1}];
 const original=String.prototype.localeCompare;
 try{
  String.prototype.localeCompare=function(){throw new Error('Locale-dependent comparator used');};
  assert.deepEqual(canonicalRun(r).attempts[0].sessions[0].assertions.map(x=>x.id),['I','i']);
 }finally{String.prototype.localeCompare=original;}
});
test('normalization is deterministic across worker completion order',()=>{
 const a=structuredClone(run);const b=structuredClone(run.attempts[0]);b.testId='testB';a.attempts.push(b);
 const reversed={...a,attempts:[...a.attempts].reverse()};
 assert.equal(JSON.stringify(canonicalRun(a)),JSON.stringify(canonicalRun(reversed)));
 assert.equal(JSON.stringify(evaluate(manifest,a)),JSON.stringify(evaluate(manifest,reversed)));
});
test('Action passes paths as arguments and preserves verified/unmet exit codes',()=>{
 const path=file('report $literal ; spaces.json',envelope());
 const action=spawnSync(process.execPath,[resolve('scripts/action-check.mjs')],{encoding:'utf8',env:{...process.env,FLOWPROOF_INPUT_REPORT:path}});
 assert.equal(action.status,0,action.stderr);
 const r=structuredClone(run);r.attempts[0].status='failed';
 writeFileSync(path,JSON.stringify(envelope(r)));
 assert.equal(spawnSync(process.execPath,[resolve('scripts/action-check.mjs')],{env:{...process.env,FLOWPROOF_INPUT_REPORT:path}}).status,1);
});
test('CLI validates manifest and rejects unknown arguments',()=>{
 assert.equal(cli('validate',file('manifest.json',manifest)).status,0);
 assert.equal(cli('unknown',file('unknown.json',manifest)).status,2);
});
