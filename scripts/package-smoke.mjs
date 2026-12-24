import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  readlinkSync, realpathSync, writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { createConnection } from 'node:net';
import { resolve, join, isAbsolute, relative } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';

const root = process.cwd(), npm = process.env.npm_execpath;
if (!npm) throw new Error('Run with npm run test:package so the exact npm CLI is available.');
mkdirSync(resolve(root, '.tmp'), { recursive: true });
const scratch = mkdtempSync(resolve(root, '.tmp', 'package-consumers-'));
const logs = join(scratch, 'command-logs');
mkdirSync(logs);
const commands = [], reports = [], generatedDemoChecks = [];
let packed, archive, manualConsumer, readmeExamplesExecuted = false;
const sha256 = value => createHash('sha256').update(value).digest('hex');
const relativePath = path => relative(root, path).replaceAll('\\', '/');

function run(label, args, cwd = root, expectedExit = 0, extraEnv = {}) {
  const number = String(commands.length + 1).padStart(2, '0');
  const logStem = number + '-' + label.replaceAll(/[^a-zA-Z0-9_-]/g, '-');
  const result = spawnSync(process.execPath, args, {
    cwd, encoding: 'utf8', env: { ...process.env, ...extraEnv },
    timeout: 120000, maxBuffer: 4 * 1024 * 1024,
  });
  const stdout = result.stdout ?? '', stderr = result.stderr ?? '';
  writeFileSync(join(logs, logStem + '.stdout.log'), stdout);
  writeFileSync(join(logs, logStem + '.stderr.log'), stderr);
  commands.push({
    label, args: args.map(arg => arg.replaceAll(root, '<checkout>')),
    cwd: relativePath(cwd) || '<checkout>', exitCode: result.status, expectedExit,
    signal: result.signal, errorCode: result.error?.code ?? null,
    stdout: relativePath(join(logs, logStem + '.stdout.log')),
    stderr: relativePath(join(logs, logStem + '.stderr.log')),
  });
  assert.equal(result.error, undefined, label + ': process error ' + result.error);
  assert.equal(result.signal, null, label + ': terminated by signal');
  assert.equal(result.status, expectedExit,
    label + ': unexpected exit\n' + stdout.slice(-12000) + '\n' + stderr.slice(-12000));
  return { stdout, stderr };
}

function cli(label, args, cwd, expectedExit = 0) {
  return run(label, [npm, 'exec', '--offline', '--no', '--', 'flowproof-contracts', ...args],
    cwd, expectedExit);
}

function snapshot(directory, excludedTop = []) {
  const result = {};
  function walk(current, prefix = '') {
    for (const name of readdirSync(current).sort()) {
      if (!prefix && excludedTop.includes(name)) continue;
      const path = join(current, name), key = prefix + name;
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) result[key] = 'link:' + readlinkSync(path);
      else if (stat.isDirectory()) {
        result[key + '/'] = 'directory';
        walk(path, key + '/');
      } else {
        assert.ok(stat.isFile(), 'Unexpected filesystem entry: ' + key);
        result[key] = sha256(readFileSync(path));
      }
    }
  }
  walk(directory);
  return result;
}

function installConsumer(name, type) {
  const directory = join(scratch, name);
  mkdirSync(directory);
  const packageJson = { name: 'flowproof-clean-consumer', version: '1.0.0', private: true };
  if (type !== undefined) packageJson.type = type;
  writeFileSync(join(directory, 'package.json'), JSON.stringify(packageJson, null, 2) + '\n');
  run('install-' + (type ?? 'no-type'),
    [npm, 'install', '--ignore-scripts', '--no-audit', '--no-fund', '--save-dev',
      archive, '@playwright/test@1.66.1'], directory);
  const installed = realpathSync(join(directory, 'node_modules/@tosundebug/flowproof'));
  const location = relative(directory, installed);
  assert.ok(location.startsWith('node_modules'));
  assert.ok(!isAbsolute(location));
  assert.equal(JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')).version,
    packed.version);
  return { directory, installed };
}

function codeBlocks(markdown) {
  return [...markdown.matchAll(/\x60\x60\x60ts\r?\n([\s\S]*?)\x60\x60\x60/g)].map(match => match[1]);
}

function recordReport(label, path, passed) {
  const bytes = readFileSync(path), envelope = JSON.parse(bytes.toString());
  assert.equal(envelope.schemaVersion, 1);
  assert.equal(envelope.result.passed, passed);
  assert.equal(envelope.run.status, passed ? 'passed' : 'failed');
  assert.equal(envelope.run.attempts.length, 1);
  const attempt = envelope.run.attempts[0];
  assert.equal(attempt.project, 'chromium');
  assert.equal(attempt.retry, 0);
  assert.equal(attempt.repeatEachIndex, 0);
  assert.equal(attempt.status, passed ? 'passed' : 'failed');
  assert.equal(attempt.expectedStatus, 'passed');
  assert.equal(attempt.hasErrors, !passed);
  assert.equal(envelope.result.scenarios.length, 1);
  const scenario = envelope.result.scenarios[0];
  assert.equal(scenario.flowId, 'record-save');
  assert.equal(scenario.scenarioId, 'happy');
  assert.equal(scenario.status, passed ? 'verified' : 'failed');
  assert.deepEqual(scenario.assertions.map(item => item.id).sort(),
    ['api-business', 'api-status', 'persisted', 'saved']);
  assert.deepEqual(scenario.steps.map(item => item.id).sort(), ['open', 'reload', 'save']);
  for (const assertion of scenario.assertions) {
    assert.equal(assertion.status, !passed && assertion.id === 'persisted' ? 'failed' : 'verified',
      label + ': wrong evidence for ' + assertion.id);
  }
  for (const step of scenario.steps) assert.equal(step.status, 'verified');
  assert.equal(attempt.sessions.length, 1);
  for (const assertion of attempt.sessions[0].assertions) assert.ok(assertion.expectCount >= 1);
  if (passed) {
    assert.equal(envelope.result.summary.verified, 1);
    assert.deepEqual(envelope.result.issues, []);
  }
  const destination = join(logs, label + '.report.json');
  writeFileSync(destination, bytes);
  reports.push({
    label, path: relativePath(destination), sha256: sha256(bytes), passed,
    assertions: Object.fromEntries(scenario.assertions.map(item => [item.id, item.status])),
    steps: Object.fromEntries(scenario.steps.map(item => [item.id, item.status])),
  });
  return envelope;
}

async function portIsOpen(port) {
  return new Promise((resolveOpen, reject) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(1000);
    socket.once('connect', () => { socket.destroy(); resolveOpen(true); });
    socket.once('error', error => {
      socket.destroy();
      if (error.code === 'ECONNREFUSED') resolveOpen(false);
      else reject(error);
    });
    socket.once('timeout', () => {
      socket.destroy();
      reject(new Error('Could not determine whether the demo server stopped.'));
    });
  });
}

async function assertPortClosed(label) {
  const deadline = Date.now() + 8000;
  while (await portIsOpen(4173)) {
    if (Date.now() >= deadline) throw new Error(label + ': loopback port 4173 is still occupied.');
    await delay(100);
  }
}

async function runManaged(label, args, directory, expectedExit = 0) {
  await assertPortClosed(label + ' before run');
  try {
    return run(label, args, directory, expectedExit, { FLOWPROOF_DEMO_PORT: '4173' });
  } finally {
    await assertPortClosed(label + ' after run');
  }
}

async function runManualExample() {
  const { directory, installed } = installConsumer('ESM manual', 'module');
  manualConsumer = directory;
  const installedBefore = snapshot(installed);
  const blocks = codeBlocks(readFileSync(join(installed, 'README.md'), 'utf8'));
  assert.equal(blocks.length, 3, 'README must have exactly three runnable TypeScript examples');
  const tr = codeBlocks(readFileSync(join(installed, 'docs/README.tr.md'), 'utf8'));
  assert.deepEqual(blocks, tr, 'English and Turkish installed code examples must stay equal');
  assert.deepEqual(blocks, codeBlocks(readFileSync(join(root, 'README.md'), 'utf8')));
  assert.deepEqual(tr, codeBlocks(readFileSync(join(root, 'docs/README.tr.md'), 'utf8')));
  mkdirSync(join(directory, 'tests/flows'), { recursive: true });
  writeFileSync(join(directory, 'flow-manifest.ts'), blocks[0]);
  writeFileSync(join(directory, 'playwright.config.ts'), blocks[1]);
  writeFileSync(join(directory, 'tests/flows/save.spec.ts'), blocks[2]);
  await assertPortClosed('manual example before run');
  const server = spawn(process.execPath, [join(installed, 'examples/crud/server.mjs')], {
    cwd: directory, env: { ...process.env, FLOWPROOF_DEMO_PORT: '4173' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '', stderr = '';
  server.stdout.on('data', data => { stdout += data; });
  server.stderr.on('data', data => { stderr += data; });
  try {
    await new Promise((resolveReady, reject) => {
      const timer = setTimeout(() => finish(new Error('Fixture did not start: ' + stderr)), 10000);
      const onData = () => {
        if (stdout.includes('listening on loopback')) finish();
      };
      const onExit = code => finish(new Error('Fixture exited ' + code + ': ' + stderr));
      const onError = error => finish(error);
      function finish(error) {
        clearTimeout(timer);
        server.stdout.off('data', onData);
        server.off('exit', onExit);
        server.off('error', onError);
        if (error) reject(error); else resolveReady();
      }
      server.stdout.on('data', onData);
      server.once('exit', onExit);
      server.once('error', onError);
      onData();
    });
    assert.match(run('manual-readme', ['node_modules/playwright/cli.js', 'test'], directory).stdout,
      /1 passed/);
    recordReport('manual-readme', join(directory, 'flowproof-report/report.json'), true);
    cli('manual-check', ['check', 'flowproof-report/report.json'], directory);
    const machine = cli('manual-check-json',
      ['check', 'flowproof-report/report.json', '--json'], directory);
    const machineResult = JSON.parse(machine.stdout);
    assert.equal(machineResult.status, 'passed');
    assert.equal(machineResult.exitCode, 0);
    assert.equal(machineResult.evidence.summary.verified, 1);
    const expectedProjectsPath = join(scratch, 'manual-expected-projects.json');
    writeFileSync(expectedProjectsPath, JSON.stringify(['chromium']));
    const matchedProjects = cli('manual-check-expected-projects',
      ['check', 'flowproof-report/report.json', '--expect-projects', expectedProjectsPath], directory);
    assert.match(matchedProjects.stdout, /Expected projects: matched/);
    const missingProjectsPath = join(scratch, 'manual-missing-projects.json');
    writeFileSync(missingProjectsPath, JSON.stringify(['chromium', 'webkit']));
    const missingProjects = cli('manual-reject-missing-project',
      ['check', 'flowproof-report/report.json', '--expect-projects', missingProjectsPath], directory, 1);
    assert.match(missingProjects.stdout, /Expected projects: mismatch/);
    cli('manual-render', ['render', 'flowproof-report/report.json', 'rendered.html'], directory);
    assert.match(readFileSync(join(directory, 'rendered.html'), 'utf8'), /Contract gate passed/);
    readmeExamplesExecuted = true;
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      await new Promise((resolveExit, reject) => {
        const timer = setTimeout(() => {
          server.kill('SIGKILL');
          reject(new Error('Manual fixture did not stop after termination.'));
        }, 6000);
        server.once('exit', () => { clearTimeout(timer); resolveExit(); });
        server.kill();
      });
    }
    writeFileSync(join(logs, 'manual-server.stdout.log'), stdout);
    writeFileSync(join(logs, 'manual-server.stderr.log'), stderr);
    await assertPortClosed('manual example after run');
  }
  assert.deepEqual(snapshot(installed), installedBefore, 'Installed package changed during manual run');
}

async function runGeneratedExample(parentType, name, demoName, includeLostSave) {
  const { directory, installed } = installConsumer(name, parentType);
  const installedBefore = snapshot(installed);
  const label = parentType ?? 'no-type';
  const targetName = demoName ?? 'flowproof-demo', target = join(directory, targetName);
  const configName = parentType === 'commonjs' ? 'playwright.config.cjs' : 'playwright.config.js';
  writeFileSync(join(directory, configName),
    "module.exports = { testDir: './ordinary-tests', reporter: [['list']] };\n");
  mkdirSync(join(directory, 'ordinary-tests'));
  writeFileSync(join(directory, 'ordinary-tests', 'unrelated.spec.js'),
    "throw new Error('SYNTHETIC_PARENT_SUITE_MUST_NOT_RUN');\n");
  writeFileSync(join(directory, 'protected-existing.txt'), 'SYNTHETIC_PARENT_FILE\n');
  const before = snapshot(directory, ['node_modules']);
  const initArgs = ['init', '--demo', ...(demoName === undefined ? [] : [demoName])];
  const initialized = cli(label + '-init', initArgs, directory);
  assert.match(initialized.stdout, /No tests were run/);
  if (demoName === undefined) assert.match(initialized.stdout, /npm --prefix flowproof-demo test/);
  assert.deepEqual(snapshot(directory, ['node_modules', targetName]), before,
    'Init changed files outside the new demo');
  assert.deepEqual(Object.keys(snapshot(target)).sort(), [
    '.gitignore', 'README.md', 'flow-manifest.ts', 'package.json',
    'playwright.flowproof.config.ts', 'save.flow.ts', 'server.mjs',
  ]);
  const demoPackage = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'));
  assert.equal(demoPackage.private, true);
  assert.equal(demoPackage.type, 'module');
  assert.equal(demoPackage.scripts.test,
    'playwright test --config playwright.flowproof.config.ts && flowproof-contracts check flowproof-report/report.json --explain');
  const generatedBefore = snapshot(target);
  cli(label + '-existing-directory', initArgs, directory, 2);
  assert.deepEqual(snapshot(target), generatedBefore, 'Refused init changed an existing directory');
  cli(label + '-existing-file', ['init', '--demo', 'protected-existing.txt'], directory, 2);
  assert.deepEqual(snapshot(directory, ['node_modules', targetName]), before,
    'Refused init changed the parent');
  assert.equal(existsSync(join(directory, 'flowproof-report')), false);
  assert.equal(existsSync(join(directory, 'test-results')), false);

  const reportPath = join(target, 'flowproof-report/report.json');
  const specPath = join(target, 'save.flow.ts');
  const originalSpec = readFileSync(specPath, 'utf8');
  if (includeLostSave) {
    const originalNavigation = "await page.goto('/');";
    assert.equal(originalSpec.split(originalNavigation).length - 1, 1,
      'The lost-save control must change exactly one navigation, preserving every oracle');
    assert.equal(existsSync(reportPath), false);
    writeFileSync(specPath, originalSpec.replace(originalNavigation,
      "await page.goto('/?mode=lost-save');"));
    try {
      await runManaged(label + '-lost-save',
        ['node_modules/playwright/cli.js', 'test', '--config',
          join(targetName, 'playwright.flowproof.config.ts')], directory, 1);
      recordReport(label + '-lost-save', reportPath, false);
      const explained = cli(label + '-lost-save-explain',
        ['check', join(targetName, 'flowproof-report/report.json'), '--explain'], directory, 1);
      assert.match(explained.stdout, /persisted/);
      assert.match(explained.stdout, /gate failed/);
      const machine = cli(label + '-lost-save-json',
        ['check', join(targetName, 'flowproof-report/report.json'), '--json', '--explain'], directory, 1);
      const machineResult = JSON.parse(machine.stdout);
      assert.equal(machineResult.status, 'failed');
      assert.equal(machineResult.exitCode, 1);
      assert.equal(machineResult.evidence.passed, false);
      assert.match(machineResult.explanation, /persisted/);
    } finally {
      writeFileSync(specPath, originalSpec);
    }
  }

  const tested = await runManaged(label + '-npm-prefix-test',
    [npm, '--prefix', target, 'test'], directory);
  assert.match(tested.stdout, /1 passed/);
  assert.match(tested.stdout, /gate passed/);
  recordReport(label + '-generated', reportPath, true);
  const explained = cli(label + '-check-from-parent',
    ['check', join(targetName, 'flowproof-report/report.json'), '--explain'], directory);
  assert.match(explained.stdout, /gate passed/);
  // Read the current authored manifest, not the manifest embedded in the evidence.
  const exported = run(label + '-export-expected-manifest', ['--input-type=module', '-e',
    "import {manifest} from './flow-manifest.ts'; process.stdout.write(JSON.stringify(manifest));"], target);
  const expectedManifest = JSON.parse(exported.stdout);
  const expectedPath = join(scratch, label + '-expected-manifest.json');
  writeFileSync(expectedPath, JSON.stringify(expectedManifest));
  const expectedProjectsPath = join(scratch, label + '-expected-projects.json');
  writeFileSync(expectedProjectsPath, JSON.stringify(['chromium']));
  const boundArgs = ['check', join(targetName, 'flowproof-report/report.json'),
    '--expect-manifest', expectedPath, '--expect-projects', expectedProjectsPath];
  if (/^(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})$/.test(process.env.GITHUB_SHA ?? ''))
    boundArgs.push('--expect-commit', process.env.GITHUB_SHA);
  const bound = cli(label + '-check-expected-contract', boundArgs, directory);
  assert.match(bound.stdout, /Expected manifest: matched/);
  assert.match(bound.stdout, /Expected projects: matched/);
  const machine = cli(label + '-bound-check-json', [...boundArgs, '--json'], directory);
  const machineResult = JSON.parse(machine.stdout);
  assert.equal(machineResult.status, 'passed');
  assert.equal(machineResult.exitCode, 0);
  assert.equal(machineResult.evidence.passed, true);
  assert.equal(machineResult.expectations.manifest, 'matched');
  assert.equal(machineResult.expectations.projects, 'matched');
  assert.equal(machineResult.expectations.commit,
    boundArgs.includes('--expect-commit') ? 'matched' : 'not_requested');
  const invalid = cli(label + '-invalid-check-json',
    ['check', join(targetName, 'flowproof-report/report.json'), '--json', '--expect-projects'], directory, 2);
  const invalidResult = JSON.parse(invalid.stdout);
  assert.equal(invalidResult.status, 'invalid_input');
  assert.equal(invalidResult.exitCode, 2);
  assert.equal(invalidResult.evidence, null);
  assert.equal(invalidResult.expectations, null);
  const missingProjectsPath = join(scratch, label + '-missing-projects.json');
  writeFileSync(missingProjectsPath, JSON.stringify(['chromium', 'webkit']));
  const missingProjects = cli(label + '-reject-missing-project',
    ['check', join(targetName, 'flowproof-report/report.json'),
      '--expect-projects', missingProjectsPath, '--expect-manifest', expectedPath], directory, 1);
  assert.match(missingProjects.stdout, /Expected projects: mismatch/);
  const machineMismatch = cli(label + '-missing-project-json',
    ['check', join(targetName, 'flowproof-report/report.json'), '--json',
      '--expect-projects', missingProjectsPath], directory, 1);
  const mismatchResult = JSON.parse(machineMismatch.stdout);
  assert.equal(mismatchResult.status, 'failed');
  assert.equal(mismatchResult.exitCode, 1);
  assert.equal(mismatchResult.evidence.passed, true);
  assert.equal(mismatchResult.expectations.projects, 'mismatch');
  if (boundArgs.includes('--expect-commit')) assert.match(bound.stdout, /Expected commit: matched/);
  expectedManifest.flows[0].scenarios[0].requiredAssertions.push('syntheticNewRequirement');
  const changedPath = join(scratch, label + '-changed-manifest.json');
  writeFileSync(changedPath, JSON.stringify(expectedManifest));
  const mismatch = cli(label + '-reject-changed-contract',
    ['check', join(targetName, 'flowproof-report/report.json'), '--expect-manifest', changedPath], directory, 1);
  assert.match(mismatch.stdout, /Expected manifest: mismatch/);
  assert.match(mismatch.stdout, /gate failed/);
  assert.ok(existsSync(join(target, 'flowproof-report/index.html')));
  assert.ok(existsSync(join(target, 'test-results')));
  assert.deepEqual(snapshot(directory, ['node_modules', targetName]), before,
    'Running the dedicated demo changed parent package/config/lock/source or wrote reports there');
  assert.deepEqual(snapshot(target, ['flowproof-report', 'test-results']), generatedBefore,
    'Running the dedicated demo changed its generated source files');
  assert.deepEqual(snapshot(installed), installedBefore, 'Running the demo changed installed package files');
  generatedDemoChecks.push({
    parentType: label, consumer: relativePath(directory), directory: relativePath(target),
    npmPrefixFromParent: true, parentFilesUnchanged: true, generatedSourcesUnchanged: true,
    installedPackageUnchanged: true, outputInsideDemo: true, serverStopped: true,
    existingDirectoryRefused: true, existingFileRefused: true,
    lostSavePersistedFailure: includeLostSave, healthyScenarioVerified: true,
  });
}

function receipt(passed, error) {
  const result = {
    passed, package: packed?.name ?? null, version: packed?.version ?? null,
    archive: packed?.filename ?? null,
    archiveSha256: archive ? sha256(readFileSync(archive)) : null,
    files: packed?.files.map(file => file.path) ?? [],
    consumer: manualConsumer ? relativePath(manualConsumer) : null,
    scratch: relativePath(scratch), environment: {
      node: process.version, platform: process.platform, arch: process.arch,
      playwright: '1.66.1', browser: 'chromium',
    },
    commands, reports, readmeExamplesExecuted, generatedDemoChecks,
    registryInstall: false,
    ...(error ? { failure: String(error.stack ?? error) } : {}),
  };
  writeFileSync(join(scratch, 'smoke-receipt.json'), JSON.stringify(result, null, 2) + '\n');
  return result;
}

try {
  run('build', [npm, 'run', 'build']);
  packed = JSON.parse(run('pack', [npm, 'pack', '--json', '--ignore-scripts']).stdout)[0];
  assert.equal(packed.name, '@tosundebug/flowproof');
  assert.equal(packed.version, JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version);
  const paths = packed.files.map(file => file.path);
  for (const path of ['dist/cli.js', 'dist/init.js', 'dist/diagnostics.js',
    'examples/crud/server.mjs', 'README.md', 'docs/README.tr.md']) assert.ok(paths.includes(path));
  assert.ok(!paths.some(path =>
    /(^|\/)(\.tmp|node_modules|test-results|private_reuse|research|evidence)(\/|$)/.test(path)));
  assert.ok(!paths.some(path =>
    /\.(?:env|npmrc|log)$|TASK|POST_RELEASE|REUSE_REGISTER|PROJE_TALIMATI/i.test(path)));
  archive = resolve(root, packed.filename);
  await runManualExample();
  await runGeneratedExample('commonjs', 'CJS tüketici Ω', 'demo akışı Ω', true);
  await runGeneratedExample(undefined, 'No type örnek', undefined, false);
  const result = receipt(true);
  process.stdout.write(JSON.stringify({
    passed: true, package: result.package, version: result.version, fileCount: paths.length,
    receipt: relativePath(join(scratch, 'smoke-receipt.json')),
    readmeExamplesExecuted, generatedDemoCases: generatedDemoChecks.length,
    lostSaveControlVerified: true, registryInstall: false,
  }) + '\n');
} catch (error) {
  receipt(false, error);
  throw error;
}
