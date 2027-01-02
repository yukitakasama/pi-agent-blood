# Contributing to pi-agent-blood

This repository ports Pi (`earendil-works/pi`) to the Blood language: one
upstream package at a time, one module at a time. This file covers how to set
up, what to run before committing, and how a change moves from a task workspace
to `main`. The prompts that drive each stage live in `prompts/`; the
deterministic translation contract is in
[`docs/blood-anything.md`](docs/blood-anything.md).

## Requirements

| Tool | Used for | Notes |
|---|---|---|
| Blood 0.0.25 (pinned) | check, lint, tests, bench, `blood-anything` gate | CI installs 0.0.25 on Linux; use 0.0.25 for every local check/gate/evidence and state the version you ran. Do not substitute other versions supported by `blood-anything`. |
| `@vincentkoc/blood-anything` | deterministic non-LLM translation and gate | Requires Node 24+. Install from the scoped npm package (`npm install -g @vincentkoc/blood-anything` or project-local `npm install --ignore-scripts @vincentkoc/blood-anything`). Report `blood-anything --version`. The unscoped npm name is unrelated. |
| Clang 16+ | AOT and release tests, native gates | Optional locally; always run in CI. On Windows, Blood's AOT link also needs MSVC C++ Build Tools and the Windows SDK. `blood-anything` native gates also need Clang 16+ and the Blood `std-store`. |
| Node 24+ | `blood-anything`, upstream baseline in benchmarks | Node is required for the tool stage and benchmarks; it is not a runtime dependency of ported Blood code. |
| Source runtimes | running the original in `blood-anything` | Only for the source language: Python 3.11+ for Python, Ruby 2.6+ for Ruby, Go 1.19+ for Go, `rustc` 1.63+ for Rust. The upstream Pi source is TypeScript, so Node 24+ is enough. |

Check the toolchain before porting:

```sh
blood --version
node --version
blood-anything --version
blood-anything doctor --build --language typescript --json
```

## Ground rules

- `upstream/pi/` is a read-only snapshot. Never edit it; a port change never
  touches upstream files. Refreshing the snapshot is its own change (see
  `upstream/README.md`).
- **Tool first, no LLM translation.** Run the deterministic `blood-anything`
  stage (`plan` -> `convert` or `bridge`/`record` -> `gate` -> `confidence`)
  before any LLM/hand translation. Do not ask an LLM to write the first draft
  when the tool supports the function, and do not use an LLM via `repair --cmd`.
  If `plan` says `manual`/`outside_contract`, record the reason and follow the
  documented boundary; stop if the module needs an unsupported effect or
  missing Blood feature. Details in `docs/blood-anything.md`.
- **LLM AI agent check gates the port.** After tool translation, an LLM agent
  integrates and checks the result against upstream and local conventions; an
  independent fresh LLM review (`prompts/review.md`) must return PASS before the
  port is approved. Tool gate PASS is evidence for sampled inputs, not proof.
- **Tool evidence is required.** Use a fresh private `.ports/` workspace per
  baseline; never edit frozen cases/expected answers/recordings/probes or drop
  probes to get a pass. `.ports/` is ignored and never committed. Record the
  tool version, plan decision, commands, seed/count, matched counts, integer
  restrictions, native tests/properties, confidence status and uncovered
  behavior in `MODULE.md`.
- Ports mirror upstream relative paths: `packages/<pkg>/src/.../*.blood`,
  snake_case file names, upstream tests in sibling `*_tests.blood` files.
  Package names, layout, and the porting order are in `PORTING.md`.
- One change ports one module: one upstream source file and its tests, or a
  small group that cannot be split because it shares types. Unrelated cleanups
  go in their own change.
- Keep deliberate divergences honest: every difference from upstream is listed
  in the package `MODULE.md` with its reason. Do not copy TypeScript behavior
  that Blood cannot express without saying so. Respect the tool contract limits
  (signed 32-bit integer wire range, UTF-8 string-length semantics by source,
  Rust `Option`/`Result` where applicable); document any manual widening or
  boundary.
- Adapted upstream code gets a `NOTICE` entry.
- Do not add Node/npm dependencies to ported code. Node is used for the
  `blood-anything` tool stage and the upstream baseline for benchmarks only.
- **JJ is the primary version control system.** In a colocated JJ repository
  (`.jj/` present), use JJ for every intermediate edit/snapshot/description/
  squash/rebase/bookmark; raw git write commands are forbidden during porting
  and review. The main workspace stays on `main` and clean. One task uses one
  task workspace and bookmark (`port/...`, `bench/...`, `chore/...`).
- **Git commit only at the end; merge only after human review.** Do not create
  a Git commit while porting or reviewing. After the LLM review PASS, create
  exactly one final Git commit on the task branch for human review. Never
  merge, enable auto-merge, or push/open a PR without explicit human approval.
  Merging to the main workspace requires human review, CI green (for a PR) and
  an explicit human merge approval, and must squash to exactly one commit.
  Nothing is ever merged by copying files into the main workspace. See
  [Version control and task workspaces](#version-control-and-task-workspaces).
- One module, one claim. Before writing code or running a conversion, check
  open `claim` issues (`gh issue list --state open --label claim`) and
  `claims/`, then open a `claim` issue
  (`.github/ISSUE_TEMPLATE/claim.yml`) and add `claims/<pkg>-<module>.md` to the
  task workspace. Never start a module someone else has claimed. See
  `claims/README.md` and `docs/workflow.md`.

## Version control and task workspaces

The repository uses **Jujutsu** as the primary version control system when
`.jj/` is present (colocated with `.git/`). The main workspace is the checkout
on `main`; it is never where code is written. One task uses one task workspace
on its own bookmark, so multiple tasks can run in parallel.

### JJ workflow (primary)

In the main workspace (which stays on `main` and clean):

```sh
jj git fetch
jj workspace add --name <task> -r main ../pi-agent-blood-<slug>
cd ../pi-agent-blood-<slug>
jj bookmark create <branch> -r @
```

Bookmark and workspace names:

| Work | Bookmark | Workspace folder |
|---|---|---|
| Port a module | `port/<pkg>/<module>` | `../pi-agent-blood-port-<pkg>-<module>` |
| Benchmark | `bench/<pkg>/<module>` | `../pi-agent-blood-bench-<pkg>-<module>` |
| Repository work | `chore/<name>` | `../pi-agent-blood-chore-<name>` |

Rules:

- The main workspace stays on `main` and clean. Do not edit files, create task
  commits, or switch tasks in it.
- Do all edits, checks and intermediate version operations in the task
  workspace; "repository root" in the docs means the task workspace root.
  Always pass `--no-pager` to JJ commands (`jj status`, `jj diff --git`,
  `jj describe -m`, `jj new`, `jj squash`, `jj rebase`, `jj absorb`,
  `jj bookmark`). Prefer change IDs; recover with `jj undo` / `jj op restore`.
- Do not use raw git write commands in a JJ repo while porting or reviewing.
  Do not use `jj edit` on a change another workspace has as its `@`. List
  workspaces with `jj workspace list`.
- Review reads the task workspace read-only. After review PASS, create the one
  final Git commit on the task branch for human review: confirm the work is in
  JJ, run `jj git export`, create the Git commit following the commit rules
  below, then run `jj git import` (or any jj command) and verify `jj st`.
- Only after human review, CI green (when a PR is used) and explicit human
  merge approval: squash exactly one commit into `main`, update the main
  workspace by fast-forwarding `main` (`jj git fetch` plus rebase/advance the
  main bookmark as configured, or `git pull --ff-only` in a Git-compatible
  step), then remove the task workspace (`jj workspace forget <task>` and
  delete the directory) and clean up the bookmark/branch.
- Abandoned work: close the claim issue with a comment, remove the task
  workspace and clean up its bookmark.

### Git-only fallback

Until the repository has `.jj/`, use a linked Git worktree as a temporary
fallback. Do not initialize JJ or rewrite history on your own during a port.
Once `.jj/` exists, the JJ rules take over.

```sh
# in the main checkout
git fetch origin
git switch main && git pull --ff-only
git worktree add ../pi-agent-blood-<slug> -b <branch> main
cd ../pi-agent-blood-<slug>
```

The same rules apply: main checkout clean, one task/workspace/branch, final
Git commit only after review PASS, human review and explicit approval before a
single-commit squash merge, then fast-forward main and remove the worktree and
branch. List worktrees with `git worktree list`; never check out one branch in
two worktrees.

## Local checks

Run from the task workspace root. The workspace covers every member package.

```sh
# Deterministic blood-anything stage (before/after integration; see docs/blood-anything.md)
blood-anything plan upstream/pi/<path> --function <name> --json
blood-anything gate .ports/<pkg>-<module> --seed <seed> --count <count> --json
blood-anything confidence .ports/<pkg>-<module> --json

# Blood workspace checks
blood check
blood lint
blood test --engine vm   # no Clang needed
blood test               # AOT, needs Clang 16+
blood test --release     # optimised AOT
```

All four Blood commands pass on the current tree. CI runs the Blood commands on
`ubuntu-latest` with Blood 0.0.25 (`.github/workflows/ci.yml`).
`blood-anything` conversion/gating is local (trusted source execution) and is
not run in CI; report its commands, seed/count, verdict and restrictions in the
module evidence. Benchmarks are not run in CI; see `docs/benchmarking.md`. For
the local install/test launcher (`pi-blood`) and syncing Pi's
config/plugins into its own data directory, see `docs/local-testing.md` and
`scripts/install-pi-blood.ps1`.

## Module lifecycle

0. **Claim** the module: check the open `claim` issues and `claims/`, open a
   `claim` issue.
1. **Task workspace and deterministic translation:** create a task workspace on
   `port/<pkg>/<module>` from up-to-date `main`; run the non-LLM
   `blood-anything` stage (plan, convert or bridge/record, gate, confidence)
   into a fresh `.ports/` workspace and record evidence.
2. **LLM AI agent integration and check:** with `prompts/port-module.md`, the
   agent reviews/integrates the generated draft into the Blood package, ports
   tests, updates docs/claim, re-syncs `port.blood` if logic changed, and runs
   the local checks. Do not create a Git commit yet.
3. **Independent LLM review:** a fresh session reviews read-only with
   `prompts/review.md`. Findings go back to the same task workspace/bookmark;
   only PASS approves the port. After PASS, create the single final Git commit
   on the task branch for human review.
4. **Human review, PR/CI and merge:** after explicit human approval, push the
   branch and open a PR (`gh pr create`) with the review's verdict and CI green.
   Merge only after explicit human merge approval (squash to one commit), then
   update the main workspace (`git pull --ff-only` or the JJ main fast-forward
   update) and remove the task workspace/worktree and branch.
5. **Benchmark** the merged module with `prompts/benchmark.md` in a new
   `bench/<pkg>/<module>` task workspace, record the comparison in
   `packages/<pkg>/BENCHMARKS.md` and the raw results under
   `packages/<pkg>/bench/results/`, and ship the record through a `bench/...`
   PR under the same JJ-final-commit/human-review rules.

The gates for each stage, including what review checks and what a benchmark
record must contain, are in `docs/workflow.md`. The tool contract is in
`docs/blood-anything.md`.

## Docs a change touches

| Change | Update |
|---|---|
| New or extended port | `claims/<pkg>-<module>.md`, package `MODULE.md` (mapping, divergences, tests, blood-anything evidence), `NOTICE`, `PORTING.md` status row, `README.md` summary when a milestone changes |
| New package | above plus `package.blood`, `packages/<pkg>/README.md`, `packages/<pkg>/MODULE.md`, and any `deps` in `package.blood` (`workspace.blood` already covers `packages/*`) |
| Benchmark | `claims/<pkg>-<module>-bench.md`, `packages/<pkg>/BENCHMARKS.md`, `packages/<pkg>/bench/results/` raw outputs |
| Upstream snapshot refresh | `upstream/README.md` revision, `README.md`, `PORTING.md`, and any divergences to re-check |
| `blood-anything` contract/version change | `docs/blood-anything.md`, `CONTRIBUTING.md`, `docs/workflow.md`, prompts, and any affected `MODULE.md` evidence |

## Commits and pull requests

- **Only one final Git commit per port, created after LLM review PASS.** Do not
  commit during the JJ/tool/LLM stages; the work lives in the task JJ change
  (or the Git-only fallback worktree) until then.
- Commit subject: imperative, package-prefixed when it touches one package:
  `ai: port streaming JSON parser`. Body: why, what differs from upstream when
  it is not already in `MODULE.md`, and `Refs #<claim issue>`. Follow upstream
  commit/PR templates and conventions where they exist; no AI attribution.
- In a JJ colocated repo, create the final Git commit only after confirming the
  JJ change, `jj git export`, the commit, and `jj git import`/`jj st` as
  described above. Never use `--no-verify`, never amend or force-push after
  review has been requested.
- One module per PR. No drive-by edits; no edits under `upstream/pi/`.
- Never commit `.ports/`, `.blood/`, `node_modules/`,
  `packages/*/bench/.baseline/`, bench logs, recordings, probes, samples or
  secrets; they are ignored or private.
- Do not amend or force-push a branch after review has been requested; reviewers
  compare against the change/commit they were given.
- Human review is required before merge. Do not push, open a PR, or merge
  without explicit human approval; never merge autonomously.
- PR body: summary, upstream files mapped, deliberate divergences,
  `blood-anything` evidence (tool/Node/Blood versions, plan decision, workspace,
  commands, seed/count, gate verdict/counts, integer restrictions, native
  tests/properties), commands run and results, benchmark status (not yet /
  linked record), review verdict, and `Closes #<claim issue>`.

## First-time setup

```sh
git clone https://github.com/yukitakasama/pi-agent-blood.git
cd pi-agent-blood
# Blood: https://github.com/anomalyco/blood (CI uses v0.0.25)
# blood-anything: @vincentkoc/blood-anything (Node 24+)
blood --version
blood-anything --version
blood check
```

If the checkout is Git-only and JJ colocation is wanted, the maintainer can
enable it with `jj git init --colocate`; until then use the Git-only fallback
above.
