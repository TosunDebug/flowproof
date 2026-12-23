import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { spawn } from 'node:child_process';
import { initializeDemo, InitError } from '../../dist/init.js';

const scratch = fs.mkdtempSync(join(tmpdir(), 'flowproof-init-'));
const moduleURL = new URL('../../dist/init.js', import.meta.url).href;
after(() => fs.rmSync(scratch, { recursive: true, force: true }));
const expectedFiles = [
  '.gitignore', 'README.md', 'flow-manifest.ts', 'package.json',
  'playwright.flowproof.config.ts', 'save.flow.ts', 'server.mjs',
];

function parent() {
  return fs.mkdtempSync(join(scratch, 'consumer-'));
}

function expectError(run, code) {
  assert.throws(run, error => {
    assert.ok(error instanceof InitError);
    assert.equal(error.code, code);
    assert.equal(error.message, 'FlowProof init: ' + code);
    return true;
  });
}

function injectOpenFailure(t, target, action = () => {}) {
  const original = fs.openSync;
  let created = 0;
  t.mock.method(fs, 'openSync', function (path, flags, ...rest) {
    if (typeof path === 'string' && path.startsWith(target) && flags === 'wx') {
      created++;
      if (created === 3) {
        action();
        throw Object.assign(new Error('PRIVATE_FAILURE_CANARY'), { code: 'ENOSPC' });
      }
    }
    return original.call(this, path, flags, ...rest);
  });
}

test('init: creates a dedicated ESM demo without changing a CommonJS parent', () => {
  const root = parent();
  const protectedFiles = {
    'package.json': '{"type":"commonjs","scripts":{"test":"node existing.cjs"}}\n',
    'package-lock.json': '{"lockfileVersion":3,"sentinel":true}\n',
    'playwright.config.cjs': 'module.exports = { testDir: "./existing" };\n',
    'existing.cjs': 'console.log("existing");\n',
  };
  for (const [name, value] of Object.entries(protectedFiles)) fs.writeFileSync(join(root, name), value);
  const target = join(root, 'Demo alanı ü');
  const result = initializeDemo(target);
  assert.equal(result.directory, fs.realpathSync(target));
  assert.deepEqual([...result.files].sort(), expectedFiles);
  assert.deepEqual(fs.readdirSync(target).sort(), expectedFiles);
  const manifest = JSON.parse(fs.readFileSync(join(target, 'package.json'), 'utf8'));
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.private, true);
  assert.match(manifest.scripts.test, /playwright test --config playwright\.flowproof\.config\.ts && flowproof-contracts check/);
  assert.ok(!fs.existsSync(join(target, 'node_modules')));
  assert.ok(!fs.existsSync(join(target, 'flowproof-report')));
  for (const [name, value] of Object.entries(protectedFiles)) {
    assert.equal(fs.readFileSync(join(root, name), 'utf8'), value);
  }
  assert.deepEqual(fs.readdirSync(root).sort(), [...Object.keys(protectedFiles), basename(target)].sort());
});

test('init: default target is beneath the caller CWD', () => {
  const root = parent();
  const old = process.cwd();
  try {
    process.chdir(root);
    assert.equal(initializeDemo().directory, join(fs.realpathSync(root), 'flowproof-demo'));
  } finally {
    process.chdir(old);
  }
});

test('init: existing files, empty directories and populated directories are preserved', () => {
  const root = parent();
  for (const kind of ['file', 'empty', 'populated']) {
    const target = join(root, kind);
    if (kind === 'file') fs.writeFileSync(target, 'keep this file');
    else {
      fs.mkdirSync(target);
      if (kind === 'populated') fs.writeFileSync(join(target, 'keep.txt'), 'keep this child');
    }
    expectError(() => initializeDemo(target), 'target_exists');
    if (kind === 'file') assert.equal(fs.readFileSync(target, 'utf8'), 'keep this file');
    else assert.deepEqual(fs.readdirSync(target), kind === 'empty' ? [] : ['keep.txt']);
  }
});

test('init: existing directory symlink or Windows junction is not followed', () => {
  const root = parent();
  const destination = join(root, 'real');
  fs.mkdirSync(destination);
  fs.writeFileSync(join(destination, 'keep.txt'), 'outside target');
  const target = join(root, 'linked');
  fs.symlinkSync(destination, target, process.platform === 'win32' ? 'junction' : 'dir');
  expectError(() => initializeDemo(target), 'target_exists');
  assert.ok(fs.lstatSync(target).isSymbolicLink());
  assert.deepEqual(fs.readdirSync(destination), ['keep.txt']);
  assert.equal(fs.readFileSync(join(destination, 'keep.txt'), 'utf8'), 'outside target');
});

test('init: missing or non-directory parent is not created or changed', () => {
  const root = parent();
  expectError(() => initializeDemo(join(root, 'absent', 'demo')), 'parent_unavailable');
  assert.deepEqual(fs.readdirSync(root), []);
  fs.writeFileSync(join(root, 'file-parent'), 'preserved');
  expectError(() => initializeDemo(join(root, 'file-parent', 'demo')), 'parent_unavailable');
  assert.equal(fs.readFileSync(join(root, 'file-parent'), 'utf8'), 'preserved');
});

test('init: invalid directory arguments expose only a fixed error code', () => {
  for (const value of ['', '   ', '\0PRIVATE_PATH_CANARY', '\nPRIVATE_PATH_CANARY', null, 42]) {
    expectError(() => initializeDemo(value), 'invalid_directory');
  }
});

test('init: a repeated call cannot alter an already created demo', () => {
  const target = join(parent(), 'demo');
  const first = initializeDemo(target);
  const before = first.files.map(name => fs.readFileSync(join(target, name)));
  expectError(() => initializeDemo(target), 'target_exists');
  first.files.forEach((name, i) => assert.deepEqual(fs.readFileSync(join(target, name)), before[i]));
});

test('init: a mid-scaffold open failure rolls back only its new destination', t => {
  const root = parent();
  const target = join(root, 'demo');
  fs.writeFileSync(join(root, 'keep.txt'), 'outside');
  injectOpenFailure(t, target);
  expectError(() => initializeDemo(target), 'write_failed');
  assert.deepEqual(fs.readdirSync(root), ['keep.txt']);
  assert.equal(fs.readFileSync(join(root, 'keep.txt'), 'utf8'), 'outside');
});

test('init: a partial write followed by ENOSPC removes its unchanged partial file', t => {
  const root = parent();
  const target = join(root, 'demo');
  const original = fs.writeSync;
  let calls = 0;
  t.mock.method(fs, 'writeSync', function (fd, buffer, offset, length, ...rest) {
    calls++;
    if (calls === 1) return original.call(this, fd, buffer, offset, Math.min(17, length), ...rest);
    throw Object.assign(new Error('PRIVATE_WRITE_CANARY'), { code: 'ENOSPC' });
  });
  expectError(() => initializeDemo(target), 'write_failed');
  assert.equal(calls, 2);
  assert.deepEqual(fs.readdirSync(root), []);
});

test('init: rollback preserves another writer file and reports incomplete cleanup', t => {
  const root = parent();
  const target = join(root, 'demo');
  injectOpenFailure(t, target, () => fs.writeFileSync(join(target, 'keep.txt'), 'another writer'));
  expectError(() => initializeDemo(target), 'cleanup_incomplete');
  assert.deepEqual(fs.readdirSync(target), ['keep.txt']);
  assert.equal(fs.readFileSync(join(target, 'keep.txt'), 'utf8'), 'another writer');
});

test('init: rollback preserves a created file subsequently edited by another writer', t => {
  const root = parent();
  const target = join(root, 'demo');
  injectOpenFailure(t, target, () => fs.writeFileSync(join(target, 'package.json'), 'user changed it'));
  expectError(() => initializeDemo(target), 'cleanup_incomplete');
  assert.deepEqual(fs.readdirSync(target), ['package.json']);
  assert.equal(fs.readFileSync(join(target, 'package.json'), 'utf8'), 'user changed it');
});

test('init: rollback refuses to clean a replacement destination', t => {
  const root = parent();
  const target = join(root, 'demo');
  const moved = join(root, 'moved');
  injectOpenFailure(t, target, () => {
    fs.renameSync(target, moved);
    fs.mkdirSync(target);
    fs.writeFileSync(join(target, 'keep.txt'), 'replacement destination');
  });
  expectError(() => initializeDemo(target), 'cleanup_incomplete');
  assert.deepEqual(fs.readdirSync(target), ['keep.txt']);
  assert.equal(fs.readFileSync(join(target, 'keep.txt'), 'utf8'), 'replacement destination');
  assert.equal(fs.readdirSync(moved).length, 2);
});

function contender(target, t) {
  const script = [
    'import { initializeDemo } from ' + JSON.stringify(moduleURL) + ';',
    'process.once("message", () => {',
    '  try { const result = initializeDemo(process.env.FP_INIT_TEST_TARGET);',
    '    process.stdout.write(JSON.stringify({ ok: true, files: result.files }));',
    '  } catch (error) { process.stdout.write(JSON.stringify({ ok: false, code: error.code })); process.exitCode = 2; }',
    '  process.disconnect();',
    '});',
    'process.send("ready");',
  ].join('\n');
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, FP_INIT_TEST_TARGET: target },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  t.after(() => child.kill());
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', value => { stdout += value; });
  child.stderr.setEncoding('utf8').on('data', value => { stderr += value; });
  const ready = new Promise((resolveReady, reject) => {
    child.once('message', resolveReady);
    child.once('error', reject);
    child.once('exit', code => reject(new Error('Contender exited before start: ' + code)));
  });
  const done = new Promise((resolveDone, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => {
      try {
        assert.equal(signal, null);
        assert.equal(stderr, '');
        resolveDone({ code, result: JSON.parse(stdout) });
      } catch (error) { reject(error); }
    });
  });
  return { child, ready, done };
}

test('init: concurrent processes cannot share or overwrite one destination', { timeout: 15000 }, async t => {
  const target = join(parent(), 'concurrent demo');
  const contenders = [contender(target, t), contender(target, t)];
  await Promise.all(contenders.map(value => value.ready));
  for (const value of contenders) value.child.send('start');
  const results = await Promise.all(contenders.map(value => value.done));
  assert.deepEqual(results.map(value => value.code).sort(), [0, 2]);
  assert.equal(results.filter(value => value.result.ok).length, 1);
  assert.equal(results.find(value => !value.result.ok).result.code, 'target_exists');
  assert.deepEqual(fs.readdirSync(target).sort(), expectedFiles);
});

