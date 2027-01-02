# Local build, install and test environment

`pi-blood` is the local test entry point for this port. It keeps its data in
its own directory and never writes to Pi's `~/.pi/agent`.

| Item | Value |
|---|---|
| Launch command | `pi-blood` (installed shim `pi-blood.cmd`) |
| Data directory | `%USERPROFILE%\.pi-blood\agent` (Blood: `~/.pi-blood/agent`) |
| Env override | `PI_CODING_AGENT_DIR` (set by the launcher; `PI_BLOOD_AGENT_DIR` overrides the location) |
| Sessions | `%USERPROFILE%\.pi-blood\agent\sessions` (separate from Pi) |
| Pi config/plugins source | `%USERPROFILE%\.pi\agent` (read-only for sync) |
| Install dir | `%LOCALAPPDATA%\pi-blood\bin` (added to user PATH) |

## Prepare the build environment

Local requirements:

- Blood 0.0.25 (pinned for this repository and CI; the installer prints the
  version it used). Use 0.0.25 for all checks, gates and port evidence; if
  `blood --version` reports another version, switch to 0.0.25 or stop/report.
- Clang 16+ for AOT and release tests (optional locally; CI always runs them).
- Node 24+ for the `@vincentkoc/blood-anything` CLI (deterministic port
  translation/gating) and the upstream benchmark baseline.
- `@vincentkoc/blood-anything` (scoped npm package) with `blood-anything` on
  `PATH`; see `docs/blood-anything.md`. It supports Blood 0.0.25; native gates
  also need Clang 16+ and the Blood `std-store`. Keep `.ports/` workspaces
  private and ignored; never commit them.
- PowerShell 5.1+ (Windows PowerShell or `pwsh`) to run the scripts.

## JJ workspace setup

This repository's checkout has a colocated Jujutsu repository (`.jj/` beside
`.git/`). A fresh clone can enable the same setup with:

```sh
jj git init --colocate
jj bookmark track main@origin
```

On Windows with `core.autocrlf=true`, nested upstream `.gitattributes` rules
(checkout of `*.ps1`/`*.bat` as CRLF) can make JJ see CRLF-only changes. Set the
repo-local conversion so JJ normalizes CRLF on snapshot without changing Git's
working tree:

```sh
jj config set --repo working-copy.eol-conversion input
```

Check `jj status` and `git status` are both clean before starting a task.

## blood-anything setup

Check the tool stage before porting (installed globally, or project-locally as
`./node_modules/.bin/blood-anything`):

```sh
blood-anything --version
blood --version
node --version
blood-anything doctor --build --language typescript --json
```

The translation/gate stage is local and trusted-code-only; it is not part of
`blood check`/CI. Record its version, commands, seed/count and gate evidence in
the module `MODULE.md`. See `docs/blood-anything.md` for the full contract.

## Install / update pi-blood

From the task workspace root (or the main workspace for a machine-level install):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-pi-blood.ps1
```

The installer:

1. prints the Blood, Clang and Node versions it found;
2. runs `blood check`, `blood lint`, `blood test --engine vm` (plus
   `blood test` and `blood test --release` when Clang is available);
3. builds `packages/coding-agent/src/cli/main.blood` with `blood build
   --release -o ...` when that entry exists and installs `pi-blood.exe` into
   `%LOCALAPPDATA%\pi-blood\bin`. Until the coding-agent CLI entry is ported,
   this step is skipped with a message (only the module tests can run);
4. installs `%LOCALAPPDATA%\pi-blood\bin\pi-blood.cmd` and adds that
   directory to the user PATH (open a new terminal to pick it up);
5. runs `scripts\sync-pi-config.ps1` to sync Pi's config and plugins.

Options: `-SkipChecks`, `-SkipSync`, `-Entry <path>`, `-InstallDir <dir>`,
`-NoPath`.

## Sync Pi plugins and configuration

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\sync-pi-config.ps1
```

`sync-pi-config.ps1` copies `%USERPROFILE%\.pi\agent` into
`%USERPROFILE%\.pi-blood\agent` (additive; it never deletes files that
pi-blood created). Copied: `settings.json`, `models.json`, `auth.json`,
`mcp.json`, `mcp-auth.json`, `models-store.json`, `trust.json`, `config/`,
`extensions/`, `skills/`, `prompts/`, `themes/`, `tools/`, `bin/`, `npm/`,
`git/` and similar user-level files - i.e. the Pi-compatible settings and
installed Pi packages/extensions. Excluded: `sessions/`, `cache/`,
`sandbox/`, `missions/`, and `*.log` / `*.bak*` files.

Re-run the sync whenever Pi's config or plugins change. Using `-DryRun` lists
what would be copied without changing anything.

## Running tests

Module checks (no entry point needed):

```sh
blood check
blood lint
blood test --engine vm
blood test              # AOT, needs Clang
blood test --release    # optimised AOT
```

`pi-blood` currently reports that no Blood binary is installed until the
coding-agent CLI entry is ported; when it exists, the launcher sets
`PI_CODING_AGENT_DIR` to `%USERPROFILE%\.pi-blood\agent` and runs the installed
`pi-blood.exe` with any arguments passed to it.

## Compatibility notes

- Pi reads its config directory from `PI_CODING_AGENT_DIR` (and `--agent-dir`);
  `pi-blood.cmd` sets it so config, extensions, skills, themes and packages
  resolve to the pi-blood data directory rather than `~/.pi/agent`.
- The sync is a copy, so pi-blood can read Pi's plugins/config without risking
  changes to the original Pi profile; to pick up Pi changes, re-run the sync.
- Pi sessions are not shared between Pi and pi-blood.
