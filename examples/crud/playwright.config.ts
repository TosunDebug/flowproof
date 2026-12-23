import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { manifest } from './manifest.js';
const root=fileURLToPath(new URL('../..',import.meta.url));
const reporter=fileURLToPath(new URL('../../dist/reporter.js',import.meta.url));
const port=Number(process.env.FLOWPROOF_DEMO_PORT ?? 4173);
const names=(process.env.FLOWPROOF_BROWSER ?? 'chromium,firefox,webkit').split(',');
if(names.some(n=>!['chromium','firefox','webkit'].includes(n)))throw new Error('Invalid demo browser');
export default defineConfig({
 testDir:'.',testMatch:'flows.spec.ts',fullyParallel:true,workers:2,retries:0,
 timeout:15000,expect:{timeout:2500},forbidOnly:Boolean(process.env.CI),
 outputDir:join(root,'test-results/demo'),
 reporter:[['line'],[reporter,{manifest,outputDir:process.env.FLOWPROOF_REPORT_DIR ?? join(root,'flowproof-report')}]],
 use:{baseURL:'http://127.0.0.1:'+port,trace:'off',screenshot:'off',video:'off'},
 projects:names.map(name=>({name,use:{browserName:name as 'chromium'|'firefox'|'webkit'}})),
 webServer:{command:'node examples/crud/server.mjs',cwd:root,url:'http://127.0.0.1:'+port+'/health',reuseExistingServer:false,timeout:15000},
});
