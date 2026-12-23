import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { resolve, join, isAbsolute, relative } from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd(), npm=process.env.npm_execpath;
if(!npm)throw new Error('Run with npm run test:package so the exact npm CLI is available.');
mkdirSync(resolve('.tmp'),{recursive:true});
const consumer=mkdtempSync(resolve('.tmp','consumer-'));
const evidence=[];
function run(args,cwd=root){
 const result=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:process.env,timeout:120000});
 evidence.push({args:args.map(a=>a.replaceAll(root,'<checkout>')),cwd:cwd===root?'<checkout>':'<consumer>',exitCode:result.status});
 if(result.status!==0)throw new Error('Smoke command failed: '+JSON.stringify(args)+'\n'+result.stdout+'\n'+result.stderr);
 return result.stdout;
}
run([npm,'run','build']);
const packed=JSON.parse(run([npm,'pack','--json','--ignore-scripts']))[0];
assert.equal(packed.name,'@tosundebug/flowproof');
const paths=packed.files.map(f=>f.path);
assert.ok(paths.includes('dist/cli.js'));
assert.ok(paths.includes('examples/crud/server.mjs'));
assert.ok(!paths.some(p=>/(^|\/)(\.tmp|node_modules|test-results|private_reuse|research|evidence)(\/|$)/.test(p)));
assert.ok(!paths.some(p=>/\.(?:env|npmrc|log)$|TASK|POST_RELEASE|REUSE_REGISTER|PROJE_TALIMATI/i.test(p)));
const archive=resolve(packed.filename);
writeFileSync(join(consumer,'package.json'),JSON.stringify({name:'flowproof-clean-consumer',version:'1.0.0',private:true,type:'module'}));
run([npm,'install','--ignore-scripts','--no-audit','--no-fund','--save-dev',archive,'@playwright/test@1.66.1'],consumer);
const installed=realpathSync(join(consumer,'node_modules/@tosundebug/flowproof'));
assert.ok(relative(consumer,installed).startsWith('node_modules'));
assert.ok(!isAbsolute(relative(consumer,installed)));
const readme=readFileSync('README.md','utf8');
const blocks=[...readme.matchAll(/\x60\x60\x60ts\r?\n([\s\S]*?)\x60\x60\x60/g)].map(m=>m[1]);
assert.equal(blocks.length,3,'README must have exactly the three runnable TypeScript examples');
const tr=[...readFileSync('docs/README.tr.md','utf8').matchAll(/\x60\x60\x60ts\r?\n([\s\S]*?)\x60\x60\x60/g)].map(m=>m[1]);
assert.deepEqual(blocks,tr,'English and Turkish code examples must stay equal');
mkdirSync(join(consumer,'tests/flows'),{recursive:true});
writeFileSync(join(consumer,'flow-manifest.ts'),blocks[0]);
writeFileSync(join(consumer,'playwright.config.ts'),blocks[1]);
writeFileSync(join(consumer,'tests/flows/save.spec.ts'),blocks[2]);
const server=spawn(process.execPath,[join(installed,'examples/crud/server.mjs')],{cwd:consumer,env:{...process.env,FLOWPROOF_DEMO_PORT:'4173'},stdio:['ignore','pipe','pipe']});
let errors='';
server.stderr.on('data',b=>{errors+=b;});
try {
 await new Promise((resolveReady,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Fixture did not start: '+errors)),10000);
  server.once('exit',code=>{clearTimeout(timer);reject(new Error('Fixture exited '+code+': '+errors));});
  server.stdout.on('data',b=>{if(b.toString().includes('listening on loopback')){clearTimeout(timer);resolveReady();}});
 });
 const output=run(['node_modules/playwright/cli.js','test'],consumer);
 assert.match(output,/1 passed/);
 const data=JSON.parse(readFileSync(join(consumer,'flowproof-report/report.json'),'utf8'));
 assert.equal(data.result.passed,true);assert.equal(data.result.summary.verified,1);
 run([npm,'exec','--offline','--','flowproof-contracts','check','flowproof-report/report.json'],consumer);
 run([npm,'exec','--offline','--','flowproof-contracts','render','flowproof-report/report.json','rendered.html'],consumer);
 assert.match(readFileSync(join(consumer,'rendered.html'),'utf8'),/Contract gate passed/);
 const receipt={package:packed.name,version:packed.version,archive:packed.filename,files:paths,consumer:relative(root,consumer),commands:evidence,readmeExamplesExecuted:true,registryInstall:false};
 writeFileSync(join(consumer,'smoke-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
 process.stdout.write(JSON.stringify({passed:true,package:receipt.package,version:receipt.version,fileCount:paths.length,consumer:receipt.consumer,readmeExamplesExecuted:true,registryInstall:false})+'\n');
} finally {
 server.kill();
}
