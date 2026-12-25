# Contributing to yolo-ai

Thanks for helping make `yolo-ai` better! Adding support for a new AI CLI takes **one line** in `lib/registry.js`, and every small fix (docs, tests, edge cases) is welcome.

> **Maintainer note:** `yolo-ai` is currently maintained by a single developer in spare time. Response times may take a few days, but every issue and PR will be reviewed.

## Quick start

```bash
git clone https://github.com/2501224066/yolo-ai.git
cd yolo-ai
npm test
```

You can test the CLI locally without installing globally:

```bash
node bin/yolo.js --list
node bin/yolo.js --dry-run claude -p "hello"
```

## Adding a new agent

Open [`lib/registry.js`](lib/registry.js) and add one entry:

```js
myagent: {
  // Confirmed from `myagent --help` on a real install
  flag: '--yolo',
  probe: ['--version'],
  native: true, // set only when the tool itself names the flag `--yolo`
},
```

### Verification rule (important)

Only add an agent whose flag has been **confirmed against that tool's `--help` output on a real install**:

- Never guess a flag: some CLIs reject unknown flags, while others silently ignore them and run without skipping permissions.
- `--version` often exits before parsing other flags, so it does not prove a permission flag exists.
- Add a brief comment citing `--help` (and note any caveats like sandbox behavior or policy overrides).

## Running tests

```bash
npm test
```

All checks in `test/smoke.js` must pass. If you change command routing (`lib/exec.js`) or path discovery (`lib/detect.js`), please add a corresponding check in `test/smoke.js`.

## Good first issues

New to the codebase? These are great places to start:

1. **Add a new verified agent** to `lib/registry.js` (with `--help` verification note).
2. **Improve `README.md` / `README.zh-CN.md`** (typos, examples, or adding your setup to *Who's using yolo-ai*).
3. **Add unit/smoke tests** in `test/smoke.js` for edge cases in `lib/detect.js` or `lib/exec.js`.
4. **Verify `aider`** (`--yes-always`) against a real Python install and update its comment in `lib/registry.js`.
5. **Improve `--list` / `--dry-run` output** for clearer diagnostics when an agent fails to probe.

## Governance: becoming a maintainer

We keep governance minimal:

- Anyone with **3 merged PRs** (including agent additions, bug fixes, tests, or docs improvements) is invited to become a maintainer with commit access.
- Existing maintainers review PRs and make consensus decisions on breaking changes.
