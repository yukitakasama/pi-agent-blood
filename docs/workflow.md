# Porting workflow

The lifecycle of one ported module, with the gate that must pass before moving
to the next stage. Prompts that drive each stage are in `prompts/`.

```
upstream module -> port (local commit) -> review -> PR + CI -> merge -> benchmark + record
                       ^                  |
                       +--- NEEDS WORK ---+
```

## Stages

### 0. Choose the module

Pick the next module from the order in `PORTING.md`. A module is one upstream
source file plus its tests, or a small group that shares types and cannot be
ported separately. If the module depends on unported modules, port those first
or state the dependency in the report instead of stubbing it.

### 1. Port — `prompts/port-module.md`

- Branch `port/<pkg>/<module>` from up-to-date `main`.
- Port source and tests; update the package docs.
- Run the local checks.
- Commit locally and **stop**. No push, no PR.
- If AOT checks cannot run locally (no Clang), say so in the report; CI runs
  them.

### 2. Review — `prompts/review.md`

A fresh session reviews the local commit read-only, comparing the port with the
upstream source in `upstream/pi/`.

Verdicts:

- **NEEDS WORK** — a blocking finding. Fix on the same branch (a new commit,
  not an amend if the review has been shared) and review again.
- **PASS** — may be pushed.

The reviewer does not fix code and does not push.

### 3. Pull request

After PASS and the user's approval, push the branch and open the PR
(`gh pr create`). CI must be green on the PR. Merge is the user's call; `main`
is never pushed to directly. A squash merge (one module, one commit on `main`)
is fine.

### 4. Benchmark — `prompts/benchmark.md`

After the PR is merged, optionally measure the merged module against the
upstream TypeScript implementation on Node and record the result. The record
ships in a `bench/<pkg>/<module>` PR whose diff is documentation and benchmark
data only; CI must still pass.

## Review gates

A PASS requires all of the following. Cite `file:line` for every finding.

1. **Scope** — one module; nothing outside the package and its docs changed; no
   edits under `upstream/pi/`.
2. **Parity** — the reviewer has read the upstream source in full next to the
   port. Behavior matches: accepted input, rejected input, error text and shape,
   ordering, limits, state machines, edge cases (empty, malformed,
   unicode/surrogates, depth, size, duplicate keys). Every intentional
   divergence is listed in `MODULE.md` with a reason, and the list is complete.
3. **Blood correctness** — ownership and borrows are right; no needless clones
   on the hot path (note any that an API forces); error propagation uses `?` /
   `fails` / `Option` as the port's API says; `caps` and `deps` in
   `package.blood` are minimal and correct; namespace and visibility follow the
   package conventions.
4. **Tests** — every upstream test for the module is ported with the same
   meaning, plus edge cases the port introduces; assertions test behavior, not
   implementation; no dependence on wall clock or hash order; fixtures match
   upstream bytes; `MODULE.md` lists what is covered and what is not.
5. **Docs** — `MODULE.md` mapping table, divergences and tests; `NOTICE` entry
   for adapted files; `PORTING.md` status; `README.md` summary when a milestone
   moved; no stale or overclaimed prose.
6. **Checks** — the reviewer reruns the commands from the repository root and
   records what ran and what passed: `blood check`, `blood lint`,
   `blood test --engine vm`, and `blood test` / `blood test --release` when
   Clang is available.
7. **Hygiene** — commit subject and body; no generated or ignored files staged;
   no secrets; no unrelated formatting.

## Benchmark record requirements

See `docs/benchmarking.md` for the harness layout and the exact sections a
`BENCHMARKS.md` record must contain. A benchmark record is accepted when:

- every number comes from a committed raw result file under
  `packages/<pkg>/bench/results/`;
- environment and versions are pinned (machine/CPU, OS, Blood version, Node/V8,
  upstream package version and commit, date UTC);
- both sides run the same fixtures and the same work per iteration;
- the table reports median and p95 per workload, MB/s and the p50 speedup, and
  the caveats section states what the numbers do not mean (value models,
  copies, one machine, no governor).
