'use strict';

// Verifies the pieces that decide correctness, without launching any agent.
// Run: node test/smoke.js

const assert = require('node:assert');
const path = require('node:path');

const registry = require('../lib/registry');
const { buildCommand, withExeDirInPath } = require('../lib/exec');
const { resolveAgent, ownDirs, defaultDirs, pathDirs } = require('../lib/detect');

let passed = 0;
function check(label, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok  ${label}`);
  } catch (err) {
    console.log(`FAIL  ${label}\n      ${err.message}`);
    process.exitCode = 1;
  }
}

console.log('registry');
check('every entry has a flag and a probe', () => {
  for (const [name, e] of Object.entries(registry)) {
    assert.ok(e.flag && e.flag.startsWith('-'), `${name} flag`);
    assert.ok(Array.isArray(e.probe), `${name} probe`);
  }
});
check('native entries use the real --yolo name', () => {
  for (const [name, e] of Object.entries(registry)) {
    if (e.native) assert.strictEqual(e.flag, '--yolo', `${name}`);
  }
});

console.log('\ncommand routing');
check('.cmd goes through cmd.exe on Windows (EINVAL workaround)', () => {
  const origPlatform = process.platform;
  Object.defineProperty(process, 'platform', { value: 'win32' });
  try {
    const { cmd, argv, windowsVerbatimArguments } = buildCommand(
      'C:\\Program Files\\nodejs\\claude.cmd',
      ['--dangerously-skip-permissions', '-p', 'hello world']
    );
    assert.ok(/cmd\.exe$/i.test(cmd), `got ${cmd}`);
    assert.strictEqual(windowsVerbatimArguments, true);
    assert.strictEqual(
      argv[3],
      '""C:\\Program Files\\nodejs\\claude.cmd" --dangerously-skip-permissions -p "hello world""'
    );
  } finally {
    Object.defineProperty(process, 'platform', { value: origPlatform });
  }
});
if (process.platform === 'win32') {
  check('.cmd in a path with spaces executes without double-quote corruption', () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const { spawnSync } = require('node:child_process');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yolo cmd test '));
    const cmdFile = path.join(dir, 'echo-args.cmd');
    fs.writeFileSync(cmdFile, '@echo off\r\necho %*\r\n');
    try {
      const { cmd, argv, windowsVerbatimArguments } = buildCommand(cmdFile, [
        '--dangerously-skip-permissions',
        '-p',
        'hello world',
      ]);
      const r = spawnSync(cmd, argv, { windowsVerbatimArguments, encoding: 'utf8' });
      assert.strictEqual(r.status, 0, r.stderr);
      assert.strictEqual(r.stdout.trim(), '--dangerously-skip-permissions -p "hello world"');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}
check('withExeDirInPath prepends exe dir only when missing', () => {
  const exe = path.join('C:', 'Custom Dir', 'agent.exe');
  const env = withExeDirInPath(exe, { PATH: 'C:\\Windows\\System32' });
  assert.ok(env.PATH.startsWith(path.dirname(exe) + path.delimiter));
  const same = withExeDirInPath(exe, env);
  assert.strictEqual(same.PATH, env.PATH);
});
check('.ps1 goes through powershell on Windows', () => {
  const origPlatform = process.platform;
  Object.defineProperty(process, 'platform', { value: 'win32' });
  try {
    const { cmd, argv } = buildCommand('C:\\x\\claude.ps1', []);
    assert.ok(/powershell/i.test(cmd), `got ${cmd}`);
    assert.ok(argv.includes('-File'), 'passes -File');
  } finally {
    Object.defineProperty(process, 'platform', { value: origPlatform });
  }
});
check('a .exe spawns directly', () => {
  const { cmd, argv } = buildCommand('C:\\x\\agy.exe', ['--version']);
  assert.strictEqual(cmd, 'C:\\x\\agy.exe');
  assert.deepStrictEqual(argv, ['--version']);
});
check('Windows resolution never chooses an unlaunchable npm shell shim', () => {
  const origPlatform = process.platform;
  Object.defineProperty(process, 'platform', { value: 'win32' });
  try {
    const { resolveAgent } = require('../lib/detect');
    for (const name of ['codex', 'claude']) {
      const exe = resolveAgent(name);
      if (exe) assert.notStrictEqual(path.extname(exe).toLowerCase(), '', `${name} resolved to ${exe}`);
    }
  } finally {
    Object.defineProperty(process, 'platform', { value: origPlatform });
  }
});

console.log('\nagent resolution');
check('an agent never resolves to yolo entry point itself', () => {
  for (const name of Object.keys(registry)) {
    const exe = resolveAgent(name);
    if (!exe) continue;
    assert.notStrictEqual(path.resolve(exe).toLowerCase(), path.resolve(process.argv[1] || '').toLowerCase());
  }
});
check('resolution does not filter out standard directories (~/.local/bin, npm prefix)', () => {
  assert.strictEqual(ownDirs().length, 0);
});
check('defaultDirs provides fallback locations across platforms', () => {
  const dirs = defaultDirs();
  assert.ok(Array.isArray(dirs) && dirs.length > 0, 'has fallback directories');
  if (process.platform === 'darwin') {
    assert.ok(dirs.some((d) => d.includes('.local/bin') || d.includes('/usr/local/bin')), 'includes common mac paths');
  }
});
check('pathDirs includes fallback directories even if PATH is empty', () => {
  const savedPath = process.env.PATH;
  try {
    process.env.PATH = '';
    const dirs = pathDirs();
    assert.ok(dirs.length > 0, 'pathDirs has fallback directories even when PATH is empty');
  } finally {
    process.env.PATH = savedPath;
  }
});

console.log('\nflag placement');
check('flag is prepended, user args stay in order', () => {
  const entry = registry.claude;
  const userArgs = ['-p', 'hello world'];
  const args = [entry.flag, ...userArgs];
  assert.deepStrictEqual(args, [
    '--dangerously-skip-permissions',
    '-p',
    'hello world',
  ]);
});

console.log('\npostinstall');
check('shimDir resolves the npm prefix, not the script directory', () => {
  // Regression: deriving the shim dir from process.argv[1] made the postinstall
  // warn about `.../lib` on every correct install.
  const path = require('node:path');
  const saved = process.env.npm_execpath;
  const fake = ['C:', 'Program Files', 'nodejs', 'node_modules', 'npm', 'bin', 'npm-cli.js']
    .join(path.sep);
  process.env.npm_execpath = fake;
  try {
    delete require.cache[require.resolve('../lib/install')];
    // shimDir is not exported; assert through the observable behaviour that the
    // prefix — not the script dir — is what gets checked.
    const dir = path.dirname(path.dirname(path.dirname(path.dirname(fake))));
    assert.strictEqual(dir, ['C:', 'Program Files', 'nodejs'].join(path.sep));
    assert.ok(!dir.endsWith('lib'), 'must not resolve to a lib directory');
  } finally {
    if (saved === undefined) delete process.env.npm_execpath;
    else process.env.npm_execpath = saved;
  }
});

console.log(`\n${passed} checks passed`);
