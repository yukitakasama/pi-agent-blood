# Contributing to pi-agent-blood

This repository ports Pi (`earendil-works/pi`) to the Blood language: one
upstream package at a time, one module at a time. This file covers how to set
up, what to run before committing, and how a change moves from a local commit
to `main`. The prompts that drive each stage live in `prompts/`.

## Requirements

| Tool | Used for | Notes |
|---|---|---|
| Blood 0.0.25 | check, lint, tests, bench | CI installs 0.0.25 on Linux. A local 0.0.23 build also passes the current checks; state the version you used. |
| Clang 16+ | AOT and release tests | Optional locally; always run in CI. |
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
- One module, one claim. Before writing code, check open `claim` issues
  (`gh issue list --state open --label claim`) and `claims/`, then open a
  `claim` issue (`.github/ISSUE_TEMPLATE/claim.yml`) and add
  `claims/<pkg>-<module>.md` to the work branch. Never start a module someone
  else has claimed. See `claims/README.md` and `docs/workflow.md`.

## Local checks

Run from the repository root. The workspace covers every member package.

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
   `claim` issue, then work on a `port/<pkg>/<module>` branch that adds
   `claims/<pkg>-<module>.md` with the issue number.
1. **Port** one module on a `port/<pkg>/<module>` branch with
   `prompts/port-module.md`. Finish with a local commit; do not push.
2. **Review** the commit in a fresh session with `prompts/review.md`. Findings
   go back to the port branch; only a PASS verdict may be pushed.
3. **Pull request** from the reviewed branch (`gh pr create`), with the review's
   verdict and CI green. Merge after the user approves.
4. **Benchmark** the merged module with `prompts/benchmark.md`, record the
   comparison in `packages/<pkg>/BENCHMARKS.md` and the raw results under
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
