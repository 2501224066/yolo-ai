# yolo-ai — one prefix for every AI CLI's skip-permissions flag

English | [中文](README.zh-CN.md)

Every AI coding CLI invents its own long, unmemorable flag to skip permission
prompts. If you switch between Claude Code, Codex, Gemini CLI, or OpenCode,
`yolo` replaces all of them with one prefix:

```bash
yolo claude                 # instead of: claude --dangerously-skip-permissions
yolo codex                  # instead of: codex --dangerously-bypass-approvals-and-sandbox
yolo agy --model opus       # instead of: agy --dangerously-skip-permissions --model opus
yolo gemini                 # instead of: gemini --yolo
```

Works in Git Bash, PowerShell, cmd.exe, zsh, and bash. It searches `PATH`, npm
and nvm directories, and common native agent install locations, so switching
terminals does not change which installed agent `yolo` can find.

## Install

```bash
npm install -g yolo-ai
```

## Usage

```
yolo <agent> [args...]        Run <agent> with its skip-permissions flag
yolo --list                   List supported agents and what is installed
yolo --dry-run <agent> ...    Print the command instead of running it
yolo --help
yolo --version
```

Arguments are passed through untouched, so interactive and non-interactive use
both work:

```bash
yolo claude                          # interactive TUI
yolo claude -p "explain this repo"   # one-shot, prints and exits
yolo claude --continue               # any flag the agent supports
```

## Supported agents

| `yolo` command | runs |
|---|---|
| `yolo claude` | `claude --dangerously-skip-permissions` |
| `yolo agy` | `agy --dangerously-skip-permissions` |
| `yolo codex` | `codex --dangerously-bypass-approvals-and-sandbox` |
| `yolo gemini` | `gemini --yolo` |
| `yolo qwen` | `qwen --yolo` |
| `yolo crush` | `crush --yolo` |
| `yolo opencode` | `opencode --auto` |
| `yolo cn` | `cn --auto` |
| `yolo aider` | `aider --yes-always` |

`yolo --list` shows which are installed on your machine.

### Adding an agent

Supporting a new agent takes **one line** in [`lib/registry.js`](lib/registry.js) — **PRs are very welcome!**

```js
myagent: { flag: '--the-real-flag', probe: ['--version'] },
```

`flag` is inserted before your arguments; `probe` is how the tool confirms it is
installed and runnable. See [CONTRIBUTING.md](CONTRIBUTING.md) for verification
rules and how to run `npm test`.

### Precedence

Some agents treat `--auto` / `--yolo` as *allow what would otherwise be asked*,
while explicit deny rules in that agent's own config still apply. Where an agent
supports both, `yolo` emits the flag that grants the widest permissions it
offers.

## Safety

> **Dangerous by design.** These flags let the agent run commands — including
> deleting files, pushing commits, installing packages — without asking. Use it
> where you'd be comfortable running the agent unsupervised.

`--dry-run` prints the exact command line without executing it, so you can
confirm what a `yolo` invocation will do:

```bash
$ yolo --dry-run opencode
bash "C:\Program Files\nodejs\opencode" --auto
```

For agents that support a sandbox, combine `yolo` with the agent's own sandbox
flag if you want unrestricted approvals without unrestricted filesystem access.

## How it works

`package.json` declares a single `bin` entry. npm generates three shims for it —
`yolo` (sh), `yolo.cmd`, `yolo.ps1` — so every shell finds it on PATH. Nothing
depends on a shell profile being loaded, which is the usual reason a
hand-written wrapper function silently stops working.

At run time `yolo` resolves the agent on PATH, prepends its flag, and hands over
the terminal (`stdio: 'inherit'`) so interactive TUIs keep their keyboard input
and colour. Exit codes and Ctrl+C are forwarded to the child.

Windows specifics handled in `lib/exec.js`:

- `.cmd` / `.bat` targets are launched through `cmd.exe /c`
- extensionless npm sh shims are launched through `bash`
- `.ps1` targets are launched through `powershell -File`

## Who's using yolo-ai

- **[@2501224066](https://github.com/2501224066)** — switches between Claude Code, Codex, Agy, and OpenCode dozens of times a day across PowerShell and Git Bash.

Using `yolo-ai` in your workflow? Open a quick PR to add your GitHub handle and setup here!

## Contributing & Governance

Supporting a new agent is a one-line change in `lib/registry.js`, and all
contributions (agents, bug fixes, tests, docs) are welcome:

- Read [CONTRIBUTING.md](CONTRIBUTING.md) to run tests (`npm test`) and pick up a `good first issue`.
- **Minimal governance:** anyone with **3 merged PRs** is invited to become a maintainer with commit access.
- **Response time:** currently maintained by one developer in spare time — replies may take a few days, but every issue and PR is reviewed.

## License

MIT

## Links

- [LINUX DO](https://linux.do/)
- [V2EX](https://www.v2ex.com/)

