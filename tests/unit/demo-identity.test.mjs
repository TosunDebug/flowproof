import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { createServer } from 'node:net';

test('synthetic record response preserves a fresh ID and one matching record on readback', async () => {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const child = spawn(process.execPath, ['examples/crud/server.mjs'], {
    env: { ...process.env, FLOWPROOF_DEMO_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await Promise.race([once(child.stdout, 'data'), once(child, 'exit').then(() => { throw Error('server exited'); }), sleep(10000, undefined, { ref: false }).then(() => { throw Error('server start timeout'); })]);
    const origin = 'http://127.0.0.1:' + port;
    const initial = await fetch(origin + '/api/records');
    const cookie = initial.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    const response = await fetch(origin + '/api/records', {
      method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Sample task' }),
    });
    const saved = await response.json();
    assert.equal(response.status, 201);
    assert.match(saved.id, /^[0-9a-f-]{36}$/);
    const state = await (await fetch(origin + '/api/records', { headers: { cookie } })).json();
    assert.equal(state.id, saved.id);
    assert.equal(state.name, 'Sample task');
    assert.deepEqual(state.records, [{ id: saved.id, name: 'Sample task' }]);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
});
