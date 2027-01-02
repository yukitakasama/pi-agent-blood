# Porting workflow

The lifecycle of one ported module, with the gate that must pass before moving
to the next stage. Prompts that drive each stage are in `prompts/`; the tool
contract and translation details are in [`docs/blood-anything.md`](blood-anything.md).

```text
claim (issue)
  -> jj task workspace
  -> blood-anything deterministic translation + gate (no LLM)
  -> LLM AI agent integration/check
  -> independent LLM review PASS (port approved)
  -> final Git commit (only now)
  -> human review + PR/CI
  -> merge to main workspace (human-approved, one squash commit)
  -> benchmark + record
```

Three different approvals exist and must not be conflated:

1. **Tool gate PASS** — `blood-anything gate` passed on the sampled/recorded
   inputs and properties for the workspace candidate. It is behavioral evidence
   for that sample, not a proof.
2. **LLM review PASS** — an independent agent review of the tool output,
   integrated port, tests and docs approves the **port** for handoff.
3. **Human merge approval** — a human reviews the final Git commit (and CI, for
   a PR) and explicitly approves merging it into the main workspace. Agents
   never merge on their own.

## Version control and task workspaces

The primary version control system is **Jujutsu (JJ)** when the repository is
colocated (`.jj/` present with `.git/`). The main workspace stays on `main` and
clean; every task runs in its own task workspace on its own bookmark. The final
Git commit is created only after the port is approved, for human review.

### JJ workflow (primary, `.jj/` present)

In the main workspace:

```sh
jj git fetch
jj workspace add --name <task> -r main ../pi-agent-blood-<slug>
cd ../pi-agent-blood-<slug>
jj bookmark create <branch> -r @
```

Replace `<task>`/`<slug>`/`<branch>` as below. `-r main` puts the new
working-copy commit on top of `main`; `jj workspace add` creates a separate
working copy so parallel tasks do not touch the main workspace or each other.

| Work | Bookmark | Workspace folder |
|---|---|---|
| Port a module | `port/<pkg>/<module>` | `../pi-agent-blood-port-<pkg>-<module>` |
| Benchmark | `bench/<pkg>/<module>` | `../pi-agent-blood-bench-<pkg>-<module>` |
| Repository work | `chore/<name>` | `../pi-agent-blood-chore-<name>` |

Rules:

- The main workspace is for reading, fetching and fast-forwarding `main` after
  a merge. Never edit files, create task commits, or switch tasks in it.
- All edits, checks and intermediate commits are in the task workspace. In a JJ
  repo, use JJ for snapshots and history:
  `jj status`, `jj diff --git`, `jj describe -m`, `jj new`, `jj squash`,
  `jj rebase -o main`, `jj absorb`, `jj bookmark`; always pass `--no-pager`.
  Prefer change IDs over commit IDs; `jj undo` / `jj op restore` recover
  mistakes.
- Do **not** run raw git write commands during porting/review. Do not create a
  Git commit until the independent LLM review passes. Do not use `jj edit` on a
  change another workspace has as its `@`.
- Review reads the task workspace of the change under review (or the same
  change IDs) read-only; it never edits it.
- **Final handoff:** after LLM review PASS, confirm the work is in the JJ change,
  run `jj git export`, create the single final Git commit on the task branch
  following the repository commit rules, then run `jj git import` (or any jj
  command) and verify with `jj st`. This is the only Git commit for the task.
- **Merge:** only after human review, CI green (for a PR) and explicit human
  approval. Squash-merge to exactly one commit on `main`; never merge
  autonomously. Update the main workspace by fast-forwarding `main` (`jj git
  fetch` and rebase/advance the main bookmark as configured, or `git pull
  --ff-only` in a Git-compatible step), then remove the task workspace
  (`jj workspace forget <task>` and delete the directory) and clean up the
  bookmark as needed.
- Abandoned work: comment why on the claim issue, close it, and remove the task
  workspace/bookmark.

### Git-only fallback (for clones without `.jj/`)

This checkout now has a colocated JJ repository. A fresh Git clone can enable
the same setup with `jj git init --colocate` and
`jj bookmark track main@origin`; on Windows CRLF checkouts also set
`jj config set --repo working-copy.eol-conversion input` (see
`docs/local-testing.md`). Until `.jj/` exists in a clone, use a linked Git
worktree as a temporary fallback; do not rewrite history on your own. Once
`.jj/` exists, the JJ rules above take over.

```sh
# in the main checkout
git fetch origin
git switch main && git pull --ff-only
git worktree add ../pi-agent-blood-<slug> -b <branch> main
cd ../pi-agent-blood-<slug>
```

The same main-checkout, one-task-one-workspace, final-Git-commit and
human-approved squash-merge rules apply. List worktrees with
`git worktree list`; remove via `git worktree remove ../pi-agent-blood-<slug>`
and delete the branch after merge/abandonment.

## Stages

### 0. Choose and claim the module

Pick the next module from the order in `PORTING.md`. A module is one upstream
source file plus its tests, or a small group that shares types and cannot be
ported separately. If the module depends on unported modules, port those first
or state the dependency in the report instead of stubbing it.

Before writing code, make sure nobody else holds the module and claim it:

```sh
gh issue list --state open --label claim --limit 100 --json number,title,body
ls claims/
```

An open `claim` issue means that module is taken, even when no branch or PR is
visible yet. Open a claim issue (`.github/ISSUE_TEMPLATE/claim.yml`) with the
`claim` label and title `claim: <pkg>/<module>`; the issue is the live board.
Add `claims/<pkg>-<module>.md` to the task workspace; it is the durable record
in the repository. If the module is already claimed by someone else, stop and
report the issue number. If you abandon a claim, comment why and close the
issue. Rules are in [Claims](#claims).

### 1. Deterministic translation — `blood-anything` (no LLM)

Create the task workspace on the port bookmark (see
[Version control and task workspaces](#version-control-and-task-workspaces)).
Do not write Blood code or ask an LLM to translate first. Run the tool stage as
described in [`docs/blood-anything.md`](blood-anything.md):

- Run `blood-anything doctor --build --language typescript --json` (or the
  source language being ported) and `blood-anything plan upstream/pi/<path>
  --function <name> --json`.
- For `automatic`/`needs_types`, translate into a **fresh** private `.ports/`
  workspace with `blood-anything convert` and reviewed cases/tests/properties
  (`--cases`, `--tests`, `--props`, `--seed`, optional `--types`/`--int-range`).
  For `manual`/`outside_contract`, record the decision; use `bridge`/`record`
  and a reviewed manual boundary if possible, or stop/report an unsupported
  effect or missing Blood feature. Do not use an LLM via `repair --cmd`.
- Require `blood-anything gate` to pass, then check `confidence`. `diff` alone
  is not a verdict. Record tool version, Blood/Node versions, plan decision,
  seed/count, matched counts by group, integer restrictions, native tests,
  properties and uncovered behavior.
- Never edit frozen cases, expected answers, recordings, baseline or probes to
  get a pass; never drop a probe. A new source baseline needs a new workspace.
  `.ports/` is private and ignored by Git; never commit it. Run only trusted
  code.
- Keep `.ports/<...>/port.blood` as the single-function verification harness.
  The integrated package function must stay logically identical to the gated
  candidate, or the agent must update `port.blood` and rerun the gate.

### 2. LLM AI agent integration and check

The porting session (LLM AI agent) reviews and integrates the deterministic
output using `prompts/port-module.md`:

- Read the upstream source, generated `port.blood`, gate evidence and package
  docs. Map exports/types/errors into the Blood package: upstream-mirrored path,
  snake_case file, `pi_*` package name, `caps`/`deps`, visibility and upstream
  symbol names.
- Preserve behavior and edge cases; list every intentional divergence in
  `MODULE.md` with its reason. Respect the tool's contract limits (signed
  32-bit integer wire range, UTF-8 string length semantics, no silent widening
  to floats/objects/stateful behavior) and Blood idioms/ownership.
- Port all upstream tests into sibling `*_tests.blood`; add focused regressions
  for counterexamples or boundaries the tool exposed. Keep native
  `port_tests.blood`/properties in the gate workspace as described by the tool.
- Update `claims/<pkg>-<module>.md`, `MODULE.md` (mapping, divergences, tests
  and a **blood-anything evidence** block), `NOTICE`, `PORTING.md` status and
  `README.md` when a milestone moved.
- Run the tool confidence check again and the local Blood checks. If the
  integrated logic changed, re-sync `port.blood` and rerun the same seed/count,
  then a fresh seed.

### 3. Independent LLM review — `prompts/review.md`

A fresh AI agent session reviews the task workspace read-only, comparing the
port with `upstream/pi/`, the tool evidence and this repository's rules. The
main workspace is not touched.

Verdicts:

- **NEEDS WORK** — a blocking finding. Fix in the same task workspace/bookmark
  (keep intermediate changes in JJ; do not amend a shared final Git commit),
  rerun the tool gate if the verified logic changed, and review again.
- **PASS** — the port is approved for handoff. Do not push, open a PR, or merge
  yet. The reviewer does not fix code.

### 4. Final Git commit — only after PASS

After PASS, create the single final Git commit on the task branch for human
review, following [Version control and task workspaces](#version-control-and-task-workspaces)
and the commit rules in `CONTRIBUTING.md`:

- In a colocated JJ repo: confirm the change is in JJ, `jj git export`, create
  the Git commit on the task branch, then `jj git import` and verify `jj st`.
- In the Git-only fallback: commit in the task worktree on its branch.
- One commit; subject/body per repository conventions and `Refs #<claim
  issue>`; no `.ports/`, generated/ignored files, or secrets.
- Stop for human review. No push or PR without explicit human approval.

### 5. Human review, PR/CI and merge to main workspace

- A human reviews the final Git commit (and the review report). With explicit
  human approval, push the branch and open the PR (`gh pr create`). CI must be
  green on the PR.
- Merging is never autonomous. After human review and explicit merge approval,
  squash-merge to exactly one commit on `main` (one module, one commit).
- After the merge, bring the change into the main workspace only by updating
  `main` (fast-forward/`git pull --ff-only` or the configured JJ/`main`
  fast-forward update), then remove the task workspace/worktree and branch/bookmark.
  This is the only way code reaches the main workspace; never copy files into it.
- Abandoned work: comment why on the claim issue, close it, and remove the task
  workspace/worktree and branch.

### 6. Benchmark — `prompts/benchmark.md`

After the port is merged into the main workspace, optionally measure the merged
module against the upstream TypeScript implementation on Node and record the
result. A benchmark is claimed too: a `claim` issue titled
`claim: bench <pkg>/<module>` with `Kind: benchmark`, and
`claims/<pkg>-<module>-bench.md` in the task workspace. The record ships in a
`bench/<pkg>/<module>` PR whose body says `Closes #<claim issue>` and whose
diff is documentation and benchmark data only; CI must still pass. The
benchmark follows the same JJ-first, final-Git-commit, human-reviewed merge
rules.

## Claims

A claim has two parts with one lifecycle:

| Part | Where | Purpose |
|---|---|---|
| Claim issue | GitHub, label `claim`, title `claim: <pkg>/<module>` (benchmark: `claim: bench <pkg>/<module>`, `Kind: benchmark`) | Live board for everyone: `gh issue list --state open --label claim` |
| Claim file | `claims/<pkg>-<module>.md` (benchmark: `claims/<pkg>-<module>-bench.md`) in the task workspace | Durable record in the repo; format in `claims/README.md` |

Rules:

- One module, one open claim. Never start a module whose claim issue is open
  under another owner.
- Open the claim issue before writing code or running a conversion. The claim
  file lands with the work and names the issue number.
- The PR body says `Closes #<issue>` so the claim closes when the PR merges.
- Abandoned work: comment why on the issue and close it, so someone else can
  take the module.
- The claim covers the upstream path(s) in the issue. If the scope changes,
  edit the issue and the claim file before continuing.

## Review gates

A PASS requires all of the following. Cite `file:line` for every finding.

1. **Claim and scope** — the module has an open `claim` issue with the right
   title, label and owner; no other open claim covers the same upstream
   file(s); the task workspace carries a matching `claims/<pkg>-<module>.md`;
   the PR body will say `Closes #<issue>`; one module only; nothing outside the
   package and its docs changed; no edits under `upstream/pi/`.
2. **Tool-first evidence (`blood-anything`)** — the deterministic non-LLM stage
   was actually run before LLM integration: plan decision (`automatic`,
   `needs_types`, `manual` or `outside_contract`) is recorded with a reason;
   a fresh private `.ports/` workspace was used; reviewed cases/tests/properties
   and seed/count are recorded; `gate` passed and `confidence` is current;
   matched counts by group, native tests, properties and integer restrictions
   are reported honestly; frozen inputs/answers/recordings were not edited and
   probes were not dropped; no LLM translation/repair was used for the first
   pass; `.ports/` is ignored and not staged; the integrated function matches
   the gated `port.blood` logic or was re-gated. A manual/outside-contract
   boundary is justified, not silently hand-ported.
3. **Parity with upstream** — the reviewer has read the upstream source in full
   next to the port. Behavior matches: accepted input, rejected input, error
   text and shape, ordering, limits, state machines, edge cases (empty,
   malformed, unicode/surrogates, depth, size, duplicate keys). Tool contract
   limits are respected (signed 32-bit integer wire range, string-length
   semantics by source, Rust `Option`/`Result` where applicable); no silent
   widening to floats, objects, exceptions or stateful behavior. Every
   intentional divergence is listed in `MODULE.md` with a reason, and the list
   is complete.
4. **Blood correctness** — ownership and borrows are right; no needless clones
   on the hot path (note any that an API forces); error propagation uses `?` /
   `fails` / `Option` as the port's API says; `caps` and `deps` in
   `package.blood` are minimal and correct; namespace, visibility and file
   naming follow the package conventions; Blood idioms from the tool/compiler
   guides are followed (no `mut` bindings, `s.push` over concatenation in
   loops, method lengths, short option forms, no `dbg()`/block comments in
   pure ports, no unjustified `unsafe`).
5. **Tests** — every upstream test for the module is ported with the same
   meaning, plus edge cases the port introduces and regressions for tool
   counterexamples; assertions test behavior, not implementation; no dependence
   on wall clock or hash order; fixtures match upstream bytes; native
   `port_tests.blood`/properties are consistent with the gate; `MODULE.md` lists
   what is covered and what is not.
6. **Docs** — `MODULE.md` mapping table, divergences, tests and the
   **blood-anything evidence** block (tool/Node/Blood versions, decision,
   commands, seed/count, gate counts, restrictions, native tests/properties,
   confidence, uncovered behavior, adaptation notes); `NOTICE` entry for adapted
   files; `PORTING.md` status; `README.md` summary when a milestone moved; no
   stale or overclaimed prose (sampled evidence is not a proof).
7. **Checks** — the reviewer reruns and records what ran and what passed:
   `blood-anything confidence .ports/<...> --json` (and `gate` with the recorded
   seed/count when needed), `blood check`, `blood lint`,
   `blood test --engine vm`, and `blood test` / `blood test --release` when
   Clang is available. Report the Blood, Node and `blood-anything` versions.
8. **Hygiene and VCS** — work is in the task JJ workspace/change/bookmark (or
   Git-only fallback worktree) and the main workspace is still on a clean
   `main`; no raw git write commands in a JJ repo and no premature Git commit;
   `.ports/`, `.blood/`, generated/ignored files and secrets are not staged;
   commit subject and body are ready for the post-PASS final Git commit and
   include `Refs #<claim issue>`; no unrelated formatting or debug output.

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
