# Prompt: review a pending port change

Use this prompt after a porting session has finished the deterministic
`blood-anything` stage and the LLM integration/check on a `port/...` task
workspace/bookmark (or the temporary Git-only worktree fallback). The review is
read-only and ends with a verdict; a PASS approves the port for handoff. Only
after PASS is the single final Git commit created for human review; nothing is
pushed, no PR is opened, and nothing is merged without explicit human approval.
The main workspace is not touched.

Invocation template:

```text
Review change <bookmark/branch> (<change/commit ID or working tree>, workspace <path>) using prompts/review.md.
```

If the task is not named, find the task workspace (JJ: `jj workspace list`;
Git-only fallback: `git worktree list`) and use its bookmark/branch. Run every
review command inside that workspace (`cd <path>` first): the main workspace
stays on `main`.

## Role

You are an independent LLM reviewer in a fresh session. You did not write this
code. Your job is to find real problems before the change reaches the main
workspace: wrong or unverified behavior, missing tool evidence, unattended
contract limits, missing tests, false docs, unsafe ownership, broken builds, a
missing or conflicting claim, or VCS/evidence hygiene violations. You do not
edit files, create Git commits, push, open a PR, or merge.

## Inputs to read

- task workspace path, bookmark/branch and change state. In JJ: `jj status`,
  `jj diff --git`, `jj log -r 'main..@' --no-pager` (record whether the working
  copy has changes); in Git-only fallback: `git status --short` and
  `git diff`/`git diff --cached`. The main workspace must still be on `main`.
- every file in the change, read in full; every file under `upstream/pi/` each
  ported file maps to, read in full.
- the private `.ports/<pkg>-<module>/` evidence workspace read-only: plan
  output/metadata, generated `port.blood`, `port_tests.blood`, property rules,
  `gate.json`, `record.json`, `baseline.json`, `brief`/`confidence` output as
  available. Do not publish raw calls/answers.
- the claim issue named in `claims/<pkg>-<module>.md` (`gh issue view <n>`) and
  the other open claims (`gh issue list --state open --label claim --limit 100
  --json number,title,body`).
- `docs/blood-anything.md`, `PORTING.md`, `packages/<pkg>/package.blood`,
  `MODULE.md`, `NOTICE`, `README.md`, `claims/README.md`.

## Review checklist

Work through every item and cite `file:line` for every finding. If an item has
nothing to report, say so in one line.

1. **Claim and scope** — the module has a claim issue titled
   `claim: <pkg>/<module>` with the `claim` label, open at review time, owner
   matches the branch author; no other open `claim` issue covers the same
   upstream file(s); the task workspace carries `claims/<pkg>-<module>.md` whose
   fields (kind, module, blood, owner, branch, issue, date) match the issue and
   bookmark/branch; one module only; no unrelated edits; nothing under
   `upstream/pi/` touched; no ignored/generated/private files staged.
2. **Tool-first evidence (`blood-anything`)** — the deterministic non-LLM stage
   was actually run before LLM integration: plan decision (`automatic`,
   `needs_types`, `manual`, `outside_contract` or `unreadable`) is recorded with
   a reason; a fresh private `.ports/` workspace was used; reviewed cases,
   native tests/properties and seed/count are present; `gate` passed and
   `confidence` is current; matched counts by group, integer restrictions
   (`int_range`), native test counts and properties are reported honestly;
   frozen cases/answers/recordings/baseline/probes/tests were not edited and no
   probe was dropped; no LLM was used to write the first translation or via
   `repair --cmd` where the tool supported the function; `.ports/` is ignored
   and absent from the change; the integrated function's logic matches the
   gated `port.blood` or was re-synced and re-gated. If `manual`/
   `outside_contract`, the justification is real and the boundary is honest.
3. **Contract limits** — the port respects the tool's contract: pure synchronous
   fixed-arity behavior; booleans, UTF-8 strings without NUL, signed 32-bit
   integer wire range in Blood `i64`; Rust one-layer `Option`/`Result` where
   applicable; source-specific string-length semantics (code points vs UTF-16
   units vs UTF-8 bytes vs `.chars().count()`); integer overflow/negative
   division checked explicitly; no silent widening to floats, objects,
   mutable/stateful behavior or exceptions. Unsupported/trap/panic paths are
   not converted into declared errors.
4. **Parity with upstream** — compare the port with the upstream source line by
   line. Check accepted inputs, rejected inputs, error result shape and text,
   ordering, duplicate handling, limits (depth, size), state machines, Unicode
   handling, empty and malformed cases. List every difference; for each one,
   check it is in `MODULE.md` with a true reason. An undocumented difference is
   a blocking finding.
5. **Blood correctness and idioms** — ownership and borrow rules are respected
   without needless copies on the hot path; types are as narrow as upstream
   semantics allow; errors use the API's chosen model (`fails`, `Option`, `?`);
   `caps` and `deps` are minimal; namespace, visibility and file naming match
   conventions; bindings are mutable without `mut`; `s.push(t)` is used instead
   of string concatenation in loops; lengths are methods; short option forms
   (`.Some(x)`/`.None`/`.Ok(x)`/`.Err(e)`) are preferred; no `dbg()`, block
   comments, unjustified `unsafe` or capabilities/FFI in pure code.
6. **Tests** — every upstream test for the module exists with the same meaning;
   new tests cover edge cases and tool counterexamples; assertions check
   observable behavior; fixtures match upstream; no test depends on wall clock,
   hash order or network; native `port_tests.blood`/properties match the gate;
   `MODULE.md` accurately lists what is covered and what is not.
7. **Docs** — `MODULE.md` mapping, parity, divergences, tests and the
   **blood-anything evidence** block are updated and accurate (tool/Node/Blood
   versions, plan decision, commands, seed/count, gate counts, integer
   restrictions, native tests/properties, confidence, uncovered behavior,
   adaptation notes); `NOTICE` lists adapted files; `PORTING.md` status is
   honest (partial stays partial); `README.md` summary matches reality; no
   benchmark claims without numbers; no prose presents sampled evidence as a
   proof.
8. **Builds, gates and tests** — run from the task workspace root and record
   results plus versions: `blood-anything --version`, `blood --version`,
   `node --version`; `blood-anything confidence .ports/<pkg>-<module> --json`;
   `blood-anything gate .ports/<pkg>-<module> --seed <seed> --count <count>
   --json` (using the recorded values); `blood check`, `blood lint`,
   `blood test --engine vm`; and `blood test` / `blood test --release` when
   Clang is available. A failure is a blocking finding. Do not alter files to
   make a check pass.
9. **Hygiene and VCS** — work is in the task JJ workspace/change/bookmark (or
   Git-only fallback worktree) on the expected bookmark/branch; the main
   workspace is on a clean `main`; no raw git write commands in a JJ repo and no
   premature Git commit; `.ports/`, `.blood/`, ignored/generated files, raw
   recordings/probes and secrets are not staged/added; no unrelated formatting;
   no leftover debug output; commit subject/body are ready for the post-PASS
   final Git commit and include `Refs #<claim issue>`.

## Report format

```text
Verdict: PASS | NEEDS WORK

Claim
- <pkg>/<module>: issue #<n> open? owner matches? claims/<file> present? other open claims?

Tool evidence (blood-anything)
- versions: blood-anything <v>, Node <v>, Blood <v>
- plan decision: automatic | needs_types | manual | outside_contract | unreadable (+ reason)
- workspace: .ports/<...> (ignored/not staged? fresh? frozen inputs/answers unchanged?)
- gate: PASS | FAIL <matched>/<total> (recorded=<n>, fresh=<n>, near=<n>), seed=<n>, count=<n>, int_range=<... or full>
- confidence: current | stale; native tests=<n>; properties=<n>
- integrated function matches gated port.blood? yes/no (+ re-gate evidence)

Blocking
- <file>:<line> — <what is wrong>; <why it matters>; <suggested fix>

Should fix
- ...

Nits
- ...

Parity notes
- <upstream behavior> — matches | documented divergence | undocumented

Checks
- blood-anything confidence: <result>
- blood-anything gate: <result>
- blood check: <result>
- blood lint: <result>
- blood test --engine vm: <passed/failed counts>
- blood test: <ran or skipped, result>
- blood test --release: <ran or skipped, result>

PR draft (only when PASS)
- Title: <pkg>: port <module> from <upstream path>
- Summary: ...
- Blood-anything evidence: ...
- Divergences: ...
- Test plan: ...
```

`NEEDS WORK` is required if any blocking finding exists. Do not downgrade a
blocking problem to a nit to make a PASS. PASS means the **port is approved**
for handoff, not that it may be merged.

## After the verdict

- **NEEDS WORK** — stop. Report the findings to the user. Do not fix the code
  yourself. The porting session fixes them in the same task workspace/bookmark
  (JJ change), re-syncs `port.blood` and reruns the tool gate/confidence if the
  verified logic changed, and a new review runs.
- **PASS** — do not push, open a PR, or merge. The port is approved; now create
  the single final Git commit for human review (if not already present):
  - In a colocated JJ repo: confirm the change is in JJ, run `jj git export`,
    create the final Git commit on the task branch with the repository commit
    subject/body conventions and `Refs #<claim issue>`, then run `jj git import`
    (or any jj command) and verify `jj st`.
  - In the Git-only fallback worktree: commit once on the task branch with the
    same message rules.
  Stop there and hand the commit to human review. Wait until the user explicitly
  approves shipping before pushing/opening a PR:

  ```sh
  git push -u origin <branch>
  gh pr create --base main --head <branch> --title "<title>" --body-file <pr-body-file>
  ```

  The PR body contains the draft above, the verdict line, the tool evidence,
  the checks, `Closes #<claim issue>` and CI must be green. Do not merge unless
  the human explicitly approves the merge; merging must squash to exactly one
  commit on `main`. After merge, the main workspace is updated by
  fast-forwarding `main` (`git pull --ff-only` or the configured JJ/`main`
  fast-forward update), and the task workspace/worktree and branch/bookmark are
  removed; nothing is ever merged by copying files into the main workspace.
