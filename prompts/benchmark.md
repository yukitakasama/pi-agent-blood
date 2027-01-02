# Prompt: benchmark a merged module against upstream

Use this prompt after a module's change has passed human review and been merged
into `main` (and the main workspace updated) to measure the Blood port against
the upstream TypeScript implementation on Node, and to record the result like
`packages/ai/BENCHMARKS.md`.

Invocation template:

```text
Benchmark the module merged in <PR number or merge commit> using prompts/benchmark.md.
```

If no module is named, use the last merged port commit on `main` and say which
one you picked.

## Role

You measure, record and document. You do not change the ported code, add
features, or tune the route to a better number in this prompt. An obvious
optimization you notice is a follow-up, not part of this change.

## Preconditions — check every one, report failures

- The main workspace is on `main` and clean, and the port change is merged on
  `main`. Work itself happens in a new task workspace (JJ workspace/bookmark in
  a colocated JJ repo; linked Git worktree only in the temporary Git-only
  fallback), never in the main workspace. See `docs/workflow.md`.
- The module passes `blood check` and `blood test --engine vm`.
- `blood` and `node` are installed; record both versions.
- The upstream source for the module is in `upstream/pi/`; the upstream npm
  package and version are known (for `@earendil-works/pi-*` use the version in
  `upstream/pi/packages/<pkg>/package.json` and the snapshot commit).
- The Node side needs `bench/node/node_modules` (install from the locked file,
  or say it is missing). The Blood side needs no network.
- The benchmark is claimed and nobody else holds it: check
  `gh issue list --state open --label claim` and `claims/`.

## Procedure

1. **Claim and task workspace.** Open a claim issue before any work:

   ```sh
   gh issue create --label claim --title "claim: bench <pkg>/<module>" --body-file <body-file>
   ```

   Use the fields of `.github/ISSUE_TEMPLATE/claim.yml` with Kind `benchmark`,
   the upstream path, the Blood module, Owner, Branch/bookmark
   `bench/<pkg>/<module>`, and the workloads planned. If the claim is taken,
   stop and report it. Then create the task workspace from up-to-date `main`
   and move into it (JJ primary; Git-only fallback until `.jj/` exists):

   ```sh
   # JJ repo (.jj/ present)
   jj git fetch
   jj workspace add --name bench-<pkg>-<module> -r main ../pi-agent-blood-bench-<pkg>-<module>
   cd ../pi-agent-blood-bench-<pkg>-<module>
   jj bookmark create bench/<pkg>/<module> -r @
   ```

   ```sh
   # Git-only fallback
   git fetch origin
   git switch main && git pull --ff-only
   git worktree add ../pi-agent-blood-bench-<pkg>-<module> -b bench/<pkg>/<module> main
   cd ../pi-agent-blood-bench-<pkg>-<module>
   ```

   Add `claims/<pkg>-<module>-bench.md` there (see `claims/README.md`). Every
   later step runs in this task workspace; the main workspace stays on `main`.
   In a JJ repo use JJ for intermediate changes and do not run raw git write
   commands; do not create a Git commit until the benchmark record is ready.
2. **Workloads.** One workload per behavior worth measuring: valid, invalid,
   large, control-character, boundary — whatever the module handles. Build
   fixtures once with `bench/generate.mjs`, keep them small enough to commit,
   write `bench/fixtures/manifest.json` (bytes and sha256) and regenerate
   `bench/fixtures.blood` with the same bytes. Both runtimes must consume the
   identical bytes.
3. **Node baseline.** `bench/node/run.mjs` imports the upstream implementation
   from the pinned package in `bench/node/package.json`. Calibrate iterations
   to a ~50 ms batch, 5 warmup batches, 31 timed batches, `performance.now()`,
   median and nearest-rank p95.
4. **Blood side.** Add `bench_*` functions in `bench/bench.blood` that call the
   ported functions on the same inputs with a checksum or sink. Run:

   ```sh
   blood bench --samples 31 --json > bench/results/blood.json 2> bench/results/blood.stderr.txt
   ```

5. **Same CPU.** Pin both sides where the OS allows it (for example
   `taskset -c 7` on Linux). Record the core, the machine, OS and kernel, and
   whether frequency scaling or a container made the pinning unreliable.
6. **Run again.** Repeat both sides at least once. Keep one matched pair in
   `bench/results/`. If the two runs disagree in direction, report that instead
   of a single ratio.
7. **Compute.** For each workload: decimal MB/s from p50 and fixture bytes;
   p50 speedup = upstream p50 / Blood p50. Spot-check the arithmetic by hand.
8. **Record.** Update `packages/<pkg>/BENCHMARKS.md` with the sections in
   `docs/benchmarking.md`: Environment and versions / Commands / Method /
   Workloads / Results / What this comparison does and does not mean. Every
   number in the table must come from a committed file in `bench/results/`.
   State the asymmetries (for example a forced copy on the Blood side, or
   different value models) instead of hiding them.
9. **Verify.** `git status` shows only fixtures, bench code, results and docs
   for this package. Re-run `blood check` and `blood test --engine vm`. Check
   that the doc numbers match the raw JSON.
10. **Final Git commit, review and PR.** Subject:
    `bench(<pkg>): measure <module> against upstream`. Finish the change in JJ
    (or the Git-only fallback worktree), have an independent LLM review check
    the record and numbers, and only then create the single final Git commit on
    the task branch for human review: in JJ run `jj git export`, create the Git
    commit, then `jj git import` and verify `jj st`; in Git-only fallback commit
    once on the task branch. Do not push or open a PR without explicit human
    approval. With that approval, push the branch from the task workspace and
    open a PR whose body says `Closes #<claim issue>` and whose diff is
    benchmark code, data and docs only; CI must be green. Merge only after
    human review and explicit human approval (squash to one commit); then
    update the main workspace by fast-forwarding `main` and remove the task
    workspace/worktree and bookmark/branch. Never merge autonomously or copy
    files into the main workspace. If the benchmark is abandoned, comment why,
    close the claim issue, and remove the task workspace/worktree and
    bookmark/branch.
    Report a short table (workload, Blood p50, Node p50, speedup) plus the main
    caveats.

## Rules

- Never invent, round silently, or extrapolate a number. If a run failed, say
  it failed and why.
- Keep both sides comparable: same bytes, same number of calls, same kind of
  work. When they cannot be identical (types, copies, allocation models), say
  exactly what differs and which side pays for it.
- Benchmarks are not run in CI; do not add CI jobs or thresholds for them.
- If the module has nothing worth benchmarking, say so in a sentence; do not
  create a benchmark that measures nothing.
