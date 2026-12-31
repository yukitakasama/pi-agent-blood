# Contributing to pi-agent-blood

This repository ports Pi (`earendil-works/pi`) to the Blood language: one
upstream package at a time, one module at a time. This file covers how to set
up, what to run before committing, and how a change moves from a local commit
to `main`. The prompts that drive each stage live in `prompts/`.

## Requirements

| Tool | Used for | Notes |
|---|---|---|
| Blood 0.0.25 | check, lint, tests, bench | CI installs 0.0.25 on Linux; state the version you ran. |
| Clang 16+ | AOT and release tests | Optional locally; always run in CI. On Windows, Blood's AOT link also needs MSVC C++ Build Tools and the Windows SDK. |
| Node 24+ | upstream baseline in benchmarks | Benchmarks only. |

## Ground rules

- `upstream/pi/` is a read-only snapshot. Never edit it; a port change never
  touches upstream files. Refreshing the snapshot is its own change (see
  `upstream/README.md`).
- Ports mirror upstream relative paths: `packages/<pkg>/src/.../*.blood`,
  snake_case file names, upstream tests in sibling `*_tests.blood` files.
  Package names, layout, and the porting order are in `PORTING.md`.
- One change ports one module: one upstream source file and its tests, or a
  small group that cannot be split because it shares types. Unrelated cleanups
  go in their own change.
- Keep deliberate divergences honest: every difference from upstream is listed
  in the package `MODULE.md` with its reason. Do not copy TypeScript behavior
  that Blood cannot express without saying so.
- Adapted upstream code gets a `NOTICE` entry.
- Do not add Node/npm dependencies to ported code. Node is only used to run the
  upstream baseline for benchmarks.
- `main` only changes through a reviewed pull request. Nothing is pushed before
  review.
- Never develop in the main worktree. Every change is made in its own linked
  worktree on its own branch, so work can run in parallel; the main worktree
  stays on `main` and clean, and only gets updated by `git pull --ff-only`
  after the PR merges and the review has passed. See [Worktrees](#worktrees).
- One module, one claim. Before writing code, check open `claim` issues
  (`gh issue list --state open --label claim`) and `claims/`, then open a
  `claim` issue (`.github/ISSUE_TEMPLATE/claim.yml`) and add
  `claims/<pkg>-<module>.md` to the work branch. Never start a module someone
  else has claimed. See `claims/README.md` and `docs/workflow.md`.

## Worktrees

The main worktree is the repository checkout on `main`. It is never where code
is written. One task uses one branch and one linked worktree, created as a
sibling directory named after the branch:

```sh
# in the main worktree
git fetch origin
git switch main && git pull --ff-only
git worktree add ../pi-agent-blood-<slug> -b <branch> main
cd ../pi-agent-blood-<slug>
```

Branch names and slugs:

| Work | Branch | Worktree folder |
|---|---|---|
| Port a module | `port/<pkg>/<module>` | `../pi-agent-blood-port-<pkg>-<module>` |
| Benchmark | `bench/<pkg>/<module>` | `../pi-agent-blood-bench-<pkg>-<module>` |
| Repository work | `chore/<name>` | `../pi-agent-blood-chore-<name>` |

Rules:

- The main worktree stays on `main` and clean. Do not edit files, commit, or
  switch branches in it.
- Do all edits, checks and commits in the task worktree; "repository root" in
  the docs means the task worktree root.
- List worktrees with `git worktree list`; never check out one branch in two
  worktrees.
- Review reads the task worktree read-only. Only after the review PASS, the PR
  is open, CI is green and the user approves the merge is the work brought into
  the main worktree: in the main worktree `git switch main && git pull
  --ff-only`, then `git worktree remove ../pi-agent-blood-<slug>` and delete the
  branch (`git branch -d`; use `-D` when squash-merged).
- Abandoned work: close the claim issue with a comment, then remove the
  worktree and delete the branch.

## Local checks

Run from the task worktree root. The workspace covers every member package.

```sh
blood check
blood lint
blood test --engine vm   # no Clang needed
blood test               # AOT, needs Clang 16+
blood test --release     # optimised AOT
```

All four pass on the current tree. CI runs the same commands on `ubuntu-latest`
with Blood 0.0.25 (`.github/workflows/ci.yml`). Benchmarks are not run in CI;
see `docs/benchmarking.md`. For the local install/test launcher (`pi-blood`)
and syncing Pi's config/plugins into its own data directory, see
`docs/local-testing.md` and `scripts/install-pi-blood.ps1`.

## Module lifecycle

0. **Claim** the module: check the open `claim` issues and `claims/`, open a
   `claim` issue.
1. **Worktree and port**: create a worktree on `port/<pkg>/<module>` from
   up-to-date `main`, then port one module there with `prompts/port-module.md`,
   adding `claims/<pkg>-<module>.md` with the issue number. Finish with a local
   commit; do not push.
2. **Review** the commit in a fresh session with `prompts/review.md`. Findings
   go back to the same worktree and branch; only a PASS verdict may be pushed.
3. **Pull request** from the reviewed branch (`gh pr create`), with the review's
   verdict and CI green. Merge after the user approves; then update the main
   worktree (`git pull --ff-only`) and remove the task worktree and branch.
4. **Benchmark** the merged module with `prompts/benchmark.md` in a new
   `bench/<pkg>/<module>` worktree, record the comparison in
   `packages/<pkg>/BENCHMARKS.md` and the raw results under
   `packages/<pkg>/bench/results/`, and ship the record through a `bench/...`
   PR.

The gates for each stage, including what review checks and what a benchmark
record must contain, are in `docs/workflow.md`.

## Docs a change touches

| Change | Update |
|---|---|
| New or extended port | `claims/<pkg>-<module>.md`, package `MODULE.md` (mapping, divergences, tests), `NOTICE`, `PORTING.md` status row, `README.md` summary when a milestone changes |
| New package | above plus `package.blood`, `packages/<pkg>/README.md`, `packages/<pkg>/MODULE.md`, and any `deps` in `package.blood` (`workspace.blood` already covers `packages/*`) |
| Benchmark | `claims/<pkg>-<module>-bench.md`, `packages/<pkg>/BENCHMARKS.md`, `packages/<pkg>/bench/results/` raw outputs |
| Upstream snapshot refresh | `upstream/README.md` revision, `README.md`, `PORTING.md`, and any divergences to re-check |

## Commits and pull requests

- Commit subject: imperative, package-prefixed when it touches one package:
  `ai: port streaming JSON parser`. Body: why, and what differs from upstream
  when it is not already in `MODULE.md`.
- One module per PR. No drive-by edits; no edits under `upstream/pi/`.
- Never commit `.blood/`, `node_modules/`, `packages/*/bench/.baseline/`, or
  bench logs; they are in `.gitignore`.
- Do not amend or force-push a branch after review has been requested; reviewers
  compare against the commit they were given.
- PR body: summary, upstream files mapped, deliberate divergences, commands run
  and results, benchmark status (not yet / linked record).

## First-time setup

```sh
git clone https://github.com/yukitakasama/pi-agent-blood.git
cd pi-agent-blood
# Blood: https://github.com/anomalyco/blood (CI uses v0.0.25)
blood check
```
