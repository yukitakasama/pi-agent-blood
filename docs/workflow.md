# Porting workflow

The lifecycle of one ported module, with the gate that must pass before moving
to the next stage. Prompts that drive each stage are in `prompts/`.

```
claim (issue) -> worktree + port (local commit) -> review -> PR + CI -> merge -> update main worktree -> benchmark + record
                       ^                                  |
                       +-------- NEEDS WORK -------------+
```

## Worktrees

The repository has one long-lived worktree: the main checkout, always on
`main` and clean. Every change is developed on its own branch in a linked
worktree, so several people or agent sessions can work in parallel without
touching the main worktree or each other.

- The main worktree is for reading and for fast-forwarding `main` after a PR
  merges. Never edit files, commit, or switch branches in it.
- One task, one branch, one worktree: `port/<pkg>/<module>` for a port,
  `bench/<pkg>/<module>` for a benchmark, `chore/<name>` for repository work.
  The worktree is a sibling directory named after the branch:
  `../pi-agent-blood-<slug>` (slashes in the branch become `-`).
- Create it from up-to-date `main`, in the main worktree:

  ```sh
  git fetch origin
  git switch main && git pull --ff-only
  git worktree add ../pi-agent-blood-<slug> -b <branch> main
  cd ../pi-agent-blood-<slug>
  ```

- Do all edits, checks and commits in the task worktree. The repository root
  below means the task worktree root.
- Review reads the worktree of the branch under review (or the same commit by
  hash) read-only; it never edits it.
- A change is merged into the main worktree only after the review PASS, the PR
  is open, CI is green and the user approves the merge: squash-merge the PR on
  GitHub, then in the main worktree `git switch main && git pull --ff-only`,
  remove the task worktree (`git worktree remove ../pi-agent-blood-<slug>`) and
  delete its branch (`git branch -d <branch>`; `-D` if it was squash-merged).
- Abandoned work: close the claim issue with a comment, then remove the
  worktree and delete the branch.
- `git worktree list` shows the active worktrees. Never check out the same
  branch in two worktrees.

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
Add `claims/<pkg>-<module>.md` to the work branch; it is the durable record in
the repository. If the module is already claimed by someone else, stop and
report the issue number. If you abandon a claim, comment why and close the
issue. Rules are in [Claims](#claims).

### 1. Port — `prompts/port-module.md`

- Create a worktree on branch `port/<pkg>/<module>` from up-to-date `main`
  (see [Worktrees](#worktrees)). All porting happens there; the main worktree
  stays on `main`.
- Port source and tests; update the package docs and add
  `claims/<pkg>-<module>.md` with the claim issue number.
- Run the local checks.
- Commit locally and **stop**. No push, no PR.
- If AOT checks cannot run locally (no Clang), say so in the report; CI runs
  them.

### 2. Review — `prompts/review.md`

A fresh session reviews the local commit in the task worktree read-only,
comparing the port with the upstream source in `upstream/pi/`. The main worktree
is not touched.

Verdicts:

- **NEEDS WORK** — a blocking finding. Fix on the same branch (a new commit,
  not an amend if the review has been shared) and review again.
- **PASS** — may be pushed.

The reviewer does not fix code and does not push.

### 3. Pull request

After PASS and the user's approval, push the branch from the task worktree and
open the PR (`gh pr create`). CI must be green on the PR. Merge is the user's
call; `main` is never pushed to directly. A squash merge (one module, one
commit on `main`) is fine.

After the PR merges, the change is brought into the main worktree: from the main
worktree `git switch main && git pull --ff-only`, then remove the task worktree
and delete its branch. This step is the only way code reaches the main worktree.

### 4. Benchmark — `prompts/benchmark.md`

After the PR is merged, optionally measure the merged module against the
upstream TypeScript implementation on Node and record the result. A benchmark is
claimed too: a `claim` issue titled `claim: bench <pkg>/<module>` with
`Kind: benchmark`, and `claims/<pkg>-<module>-bench.md` in the branch. The
record ships in a `bench/<pkg>/<module>` PR whose body says
`Closes #<claim issue>` and whose diff is documentation and benchmark data
only; CI must still pass.

## Claims

A claim has two parts with one lifecycle:

| Part | Where | Purpose |
|---|---|---|
| Claim issue | GitHub, label `claim`, title `claim: <pkg>/<module>` (benchmark: `claim: bench <pkg>/<module>`, `Kind: benchmark`) | Live board for everyone: `gh issue list --state open --label claim` |
| Claim file | `claims/<pkg>-<module>.md` (benchmark: `claims/<pkg>-<module>-bench.md`) in the work branch | Durable record in the repo; format in `claims/README.md` |

Rules:

- One module, one open claim. Never start a module whose claim issue is open
  under another owner.
- Open the claim issue before writing code. The claim file lands with the work
  and names the issue number.
- The PR body says `Closes #<issue>` so the claim closes when the PR merges.
- Abandoned work: comment why on the issue and close it, so someone else can
  take the module.
- The claim covers the upstream path(s) in the issue. If the scope changes,
  edit the issue and the claim file before continuing.

## Review gates

A PASS requires all of the following. Cite `file:line` for every finding.

1. **Claim and scope** — the module has an open `claim` issue with the right
   title, label and owner; no other open claim covers the same upstream
   file(s); the branch carries a matching `claims/<pkg>-<module>.md`; the PR
   body will say `Closes #<issue>`; one module only; nothing outside the
   package and its docs changed; no edits under `upstream/pi/`.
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
6. **Checks** — the reviewer reruns the commands from the task worktree root
   and records what ran and what passed: `blood check`, `blood lint`,
   `blood test --engine vm`, and `blood test` / `blood test --release` when
   Clang is available.
7. **Hygiene** — the work is in the task worktree on the expected branch and
   the main worktree is still on a clean `main`; commit subject and body; no
   generated or ignored files staged; no secrets; no unrelated formatting.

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
