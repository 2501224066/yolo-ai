'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');

// Quote a single argument for a `cmd.exe /d /s /c "..."` command line when
// spawning with `windowsVerbatimArguments: true`.
function quoteCmdArg(s) {
  if (s === '' || /[\s"&|<>^()%!]/.test(s)) {
    return `"${s.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
  }
  return s;
}

// Turn a resolved path plus its arguments into something spawnable.
//
// On Windows, Node refuses to spawn `.cmd` / `.bat` directly (EINVAL, since the
// CVE-2024-27980 fix). Those must be handed to cmd.exe. `.ps1` shims need
// powershell instead. Everything else spawns as-is.
function buildCommand(exe, args) {
  const ext = path.extname(exe).toLowerCase();

  if (process.platform === 'win32' && (ext === '.cmd' || ext === '.bat')) {
    // /d skips AutoRun, /s strips only the outermost quotes around the command
    // line. windowsVerbatimArguments prevents libuv from double-escaping quotes.
    const cmdLine = [exe, ...args].map(quoteCmdArg).join(' ');
    return {
      cmd: process.env.ComSpec || 'cmd.exe',
      argv: ['/d', '/s', '/c', `"${cmdLine}"`],
      windowsVerbatimArguments: true,
    };
  }

  if (process.platform === 'win32' && ext === '.ps1') {
    return {
      cmd: 'powershell.exe',
      argv: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', exe, ...args],
    };
  }

  // An extensionless file on Windows is a sh script (npm writes these for Git
  // Bash). cmd.exe cannot run it, and Node cannot spawn it at all — ENOENT.
  // bash can, so route through it. If bash is absent, fall through and let the
  // spawn fail with a clear message rather than silently doing nothing.
  if (process.platform === 'win32' && ext === '') {
    const bash = findBash();
    if (bash) return { cmd: bash, argv: [exe, ...args] };
  }

  return { cmd: exe, argv: args };
}

function withExeDirInPath(exe, baseEnv = process.env) {
  const exeDir = path.dirname(exe);
  const currentPath = baseEnv.PATH || '';
  const normalize = (p) =>
    process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);
  const pathList = currentPath.split(path.delimiter).filter(Boolean).map(normalize);
  if (pathList.includes(normalize(exeDir))) {
    return baseEnv;
  }
  return { ...baseEnv, PATH: currentPath ? `${exeDir}${path.delimiter}${currentPath}` : exeDir };
}

// A bare file on Windows is normally npm's Unix shell shim. It is only
// launchable when a real Bash is available; WSL's `bash.exe` launcher is not
// enough because it cannot execute a Windows-path shim in this process.
function canSpawn(exe) {
  if (process.platform !== 'win32') return true;
  return path.extname(exe) !== '' || Boolean(findBash());
}

let cachedBash;
function findBash() {
  if (cachedBash !== undefined) return cachedBash;

  const { execFileSync } = require('node:child_process');
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], 'C:\\Program Files']
    .filter(Boolean);
  const guesses = roots.map((r) => path.join(r, 'Git', 'bin', 'bash.exe'));

  for (const g of guesses) {
    try {
      if (require('node:fs').statSync(g).isFile()) {
        cachedBash = g;
        return cachedBash;
      }
    } catch {
      /* keep looking */
    }
  }

  try {
    execFileSync('bash', ['--version'], { stdio: 'ignore', timeout: 2000, windowsHide: true });
    cachedBash = 'bash';
  } catch {
    cachedBash = null;
  }
  return cachedBash;
}

// Launch the agent with its permission-skip flag prepended.
//
// stdio is inherited on purpose: these are interactive TUIs. Piping would
// break colour, resize handling and — most importantly — keyboard input.
function launch(exe, args, { dryRun = false } = {}) {
  const { cmd, argv, windowsVerbatimArguments } = buildCommand(exe, args);

  if (dryRun) {
    // Quote so the printed line can be pasted back into a shell verbatim.
    const quote = (s) => (/[\s"'$`\\]/.test(s) ? JSON.stringify(s) : s);
    if (windowsVerbatimArguments) {
      process.stdout.write(`${quote(cmd)} ${argv.join(' ')}\n`);
    } else {
      process.stdout.write(`${[cmd, ...argv].map(quote).join(' ')}\n`);
    }
    return Promise.resolve(0);
  }

  return new Promise((resolve) => {
    const env = withExeDirInPath(exe);

    const child = spawn(cmd, argv, {
      stdio: 'inherit',
      windowsHide: false,
      windowsVerbatimArguments: Boolean(windowsVerbatimArguments),
      env,
    });

    // Ctrl+C belongs to the agent, not to us. Forward it and let the child
    // decide; we exit with whatever code it reports.
    const onSigint = () => {
      if (!child.killed) {
        try {
          child.kill('SIGINT');
        } catch {
          /* already gone */
        }
      }
    };
    const onSigterm = () => {
      if (!child.killed) {
        try {
          child.kill('SIGTERM');
        } catch {
          /* already gone */
        }
      }
    };
    const cleanup = () => {
      process.off('SIGINT', onSigint);
      process.off('SIGTERM', onSigterm);
    };
    process.on('SIGINT', onSigint);
    process.on('SIGTERM', onSigterm);

    child.on('error', (err) => {
      cleanup();
      process.stderr.write(`yolo: failed to start ${cmd}: ${err.message}\n`);
      resolve(127);
    });

    child.on('exit', (code, signal) => {
      cleanup();
      if (code !== null) return resolve(code);
      // Killed by a signal: mirror the shell convention of 128 + signo.
      resolve(signal ? 128 : 1);
    });
  });
}

module.exports = { launch, buildCommand, canSpawn, withExeDirInPath };
