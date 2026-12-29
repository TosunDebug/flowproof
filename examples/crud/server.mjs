import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
const port = Number(process.env.FLOWPROOF_DEMO_PORT ?? 4173);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid demo port');
const html = readFileSync(new URL('./index.html', import.meta.url));
const sessions = new Map();
function reply(res, status, data) {
  res.writeHead(status, {'content-type':'application/json','cache-control':'no-store'});
  res.end(JSON.stringify(data));
}
async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 4096) throw new Error('Body too large');
  }
  return JSON.parse(text || '{}');
}
const server = createServer(async (req,res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  if (path === '/health') return reply(res,200,{ok:true});
  let sid = /(?:^|; )fp-session=([a-f0-9-]+)/.exec(req.headers.cookie ?? '')?.[1];
  if (!sid || !sessions.has(sid)) {
    sid = randomUUID();
    sessions.set(sid,{id:null,name:null,attempts:0,writes:0,duplicate:false});
    res.setHeader('set-cookie','fp-session='+sid+'; Path=/; SameSite=Strict; HttpOnly');
  }
  const state = sessions.get(sid);
  if (req.method === 'GET' && (path === '/' || path === '/index.html')) {
    res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
    res.end(html);
    return;
  }
  if (path !== '/api/records') return reply(res,404,{ok:false});
  if (req.method === 'GET') {
    const records = state.name === null ? [] : [{id:state.id,name:state.name}];
    if (state.duplicate) records.push({...records[0]});
    return reply(res,200,{ok:true,...state,records});
  }
  if (req.method === 'DELETE') {
    state.id=null; state.name=null; state.duplicate=false; state.writes++;
    return reply(res,200,{ok:true,id:null,name:null});
  }
  if (!['POST','PUT'].includes(req.method)) return reply(res,405,{ok:false});
  try {
    const value = await body(req);
    state.attempts++;
    const mode = req.headers['x-fixture-mode'] ?? 'persistent';
    await delay(mode === 'slow-write' ? 500 : 80);
    if (mode === 'server-error' || (mode === 'retry' && state.attempts === 1)) return reply(res,503,{ok:false});
    if (mode === 'business-error') return reply(res,200,{ok:false});
    if (typeof value.name !== 'string' || value.name.trim().length < 2) return reply(res,400,{ok:false});
    const id = req.method === 'PUT' && state.id ? state.id : randomUUID();
    if (mode !== 'lost-save') {
      state.id = mode === 'wrong-id' ? randomUUID() : mode === 'missing-id' ? null : id;
      state.name=value.name.trim(); state.duplicate=mode === 'duplicate-record'; state.writes++;
    }
    return reply(res,req.method==='POST'?201:200,{ok:true,id,name:value.name.trim()});
  } catch { return reply(res,400,{ok:false}); }
});
server.listen(port,'127.0.0.1',()=>process.stdout.write('Synthetic CRUD fixture listening on loopback\n'));
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close(()=>process.exit(0)));
