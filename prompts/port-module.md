# Prompt: port one upstream module to Blood

Use this prompt to port exactly one module from `upstream/pi/` into the Blood
workspace. The first pass is always the deterministic, non-LLM `blood-anything`
CLI; only then does the LLM AI agent review and integrate the result. It starts
by claiming the module with a GitHub issue, works in a dedicated task workspace
(JJ-first; see `CONTRIBUTING.md`), and stops with the change ready for an
independent LLM review. Do not create a Git commit yet; nothing is pushed and
no pull request is opened without explicit human approval.

Invocation template:

```text
Port the next module: <upstream path, e.g. packages/ai/src/utils/json-parse.ts>.
Use prompts/port-module.md.
```

If the user does not name a module, pick the next unclaimed one from
`PORTING.md` (see step 2) and say which one you picked and why.

## Role

You are the LLM AI agent for the integration/check stage after the
`blood-anything` tool stage. You do not replace the tool's first translation
when the tool supports the function, and you do not review your own final
work: an independent fresh LLM session reviews it with `prompts/review.md`.
You work on one module at a time and keep the change small enough to review as
one change/single final commit. You coordinate with other people through claim
issues and never take a module someone else holds.

## Scope

- In scope: one upstream source file and its test file(s) and fixtures, under
  `upstream/pi/<path>`, plus the docs that describe the port and its claim file,
  and the private `.ports/` evidence workspace used by `blood-anything`.
- Out of scope: other upstream files, unrelated refactors, formatting sweeps,
  new tooling, changes to `upstream/pi/` (read-only), benchmarks (a later
  prompt handles them), pushes, pull requests, merges and Git commits.
- If the module needs another unported file (types, helpers), either include it
  in the same change and say why it cannot be split, or stop and report the
  dependency order. Do not stub behavior silently.

## Ground rules

- `upstream/pi/` is read-only reference. Never edit, add to, or delete files
  there.
- **Tool first, no LLM translation.** Read `docs/blood-anything.md` and run the
  deterministic `blood-anything` stage before writing/adapting Blood yourself:
  `plan` -> `convert` (or `bridge`/`record`) -> `gate` -> `confidence`. Do not
  ask an LLM to write the first translation when the tool supports the
  function; do not use an LLM through `repair --cmd`. If `plan` reports
  `manual`/`outside_contract`, record the reason and use the tool's manual
  boundary only as documented; stop on unsupported effects or a missing Blood
  feature.
- **Respect the tool contract.** Core boundary: pure synchronous fixed-arity
  functions with one result over booleans, UTF-8 strings without NUL, and signed
  32-bit integers carried as Blood `i64`; Rust returns may add one layer of
  `Option`/`Result`. No silent widening to floats, objects, mutable state,
  exceptions or side effects. `plan`/`needs_types`/`manual` decisions must be
  recorded, not hidden.
- **Never tamper with evidence.** Use a fresh private `.ports/<pkg>-<module>`
  workspace for a new baseline; never edit frozen cases, expected answers,
  recordings, baselines, probes or native tests to get a pass; never drop a
  probe. `.ports/` is ignored and must not be committed. Run only trusted code.
- One module, one claim. Open the claim issue before writing code or running a
  conversion, and never pick a module that has an open `claim` issue already.
- **JJ-first VCS.** In a JJ repo (`.jj/` present), work in a dedicated task
  workspace/bookmark; the main workspace stays on `main` and clean. Use JJ for
  all intermediate snapshots/descriptions/squashes/rebase; no raw git write
  commands and no Git commit during this prompt. In a Git-only checkout use the
  linked-worktree fallback until `.jj/` exists. Details in `CONTRIBUTING.md`.
- Follow `PORTING.md`: package directory equals the upstream package directory
  under `packages/`, Blood package name `pi_<dir>` with `-` -> `_`, source
  mirroring the upstream relative path under `src/` with snake_case `.blood`
  names, upstream tests in a sibling `<name>_tests.blood`.
- Target Blood 0.0.25 (pinned for this repository; CI installs it and
  `blood-anything` supports 0.0.25). State the local `blood --version`,
  `node --version` and `blood-anything --version` you ran. If the Blood version
  is not 0.0.25, or local tooling is missing, stop and report it; do not use
  another version or silently skip the tool stage.
- No Node/npm dependencies in ported code. If the upstream module needs a
  runtime capability Blood does not have, stop and report it; do not fake it.
- Keep deliberate divergences few and documented with their reason in
  `MODULE.md`. Prefer faithful behavior over a nicer Blood API, unless the
  divergence is forced by Blood's type system; then say exactly what is forced.
- Blood idioms from the tool/compiler guides: bindings are mutable without
  `mut`; use `s.push(t)` for in-place string append; lengths are methods
  (`s.len()` is UTF-8 bytes); prefer `.Some(x)`/`.None`/`.Ok(x)`/`.Err(e)` short
  forms; no `dbg()` in pure ports, no block comments, respect ownership/borrows.

## Procedure

1. **Read first.** Read the upstream module in full: source, its tests, its
   fixtures, and the types/helpers it imports. Read `PORTING.md`,
   `docs/blood-anything.md`, the package's `package.blood`, `MODULE.md`,
   `NOTICE`, `claims/README.md` and one already-ported file in the same package
   for style.
2. **Check the claim board.** List open claims before choosing anything:

   ```sh
   gh issue list --state open --label claim --limit 100 \
     --json number,title,body,createdAt
   ```

   Also read `claims/` for modules already merged. Every open `claim` issue
   means that module is taken, even if no branch or PR is visible yet. If the
   module you were asked to port is claimed by someone else, stop and report
   the conflict (quote the issue number and owner). If you were free to pick,
   pick a different module that nothing claims.
3. **Claim it.** Open a claim issue before writing code or running a conversion:

   ```sh
   gh issue create --label claim --title "claim: <pkg>/<module>" --body-file <body-file>
   ```

   Title format: `claim: <pkg>/<module>`, with the same `<pkg>`/`<module>` slugs
   as the bookmark (for example `claim: ai/streaming-json-parser`). Body: the
   fields of `.github/ISSUE_TEMPLATE/claim.yml` - Kind (`port`), Upstream path,
   Blood target, Owner (GitHub handle, or the agent/session name if the user
   does not want it under theirs), Branch/bookmark, Scope and notes. Keep the
   issue number: the PR body must say `Closes #<issue>`. If `gh` is missing or
   unauthenticated, stop and report it; do not port a module you could not
   claim.
4. **Task workspace and bookmark.** In the main workspace make sure `main` is
   up to date, then create the task workspace from `main` and move into it
   (module slug in kebab-case; the directory is a sibling of the main
   workspace):

   ```sh
   # JJ repo (.jj/ present) - primary
   jj git fetch
   jj workspace add --name port-<pkg>-<module> -r main ../pi-agent-blood-port-<pkg>-<module>
   cd ../pi-agent-blood-port-<pkg>-<module>
   jj bookmark create port/<pkg>/<module> -r @
   ```

   Git-only fallback until `.jj/` exists:

   ```sh
   git fetch origin
   git switch main && git pull --ff-only
   git worktree add ../pi-agent-blood-port-<pkg>-<module> -b port/<pkg>/<module> main
   cd ../pi-agent-blood-port-<pkg>-<module>
   ```

   Every step below runs in this task workspace. The main workspace stays on
   `main` and is not touched again until this change is merged. In a JJ repo,
   use `jj status` / `jj diff --git` / `jj describe -m` / `jj squash` as you
   work; do not run raw git write commands.

5. **Deterministic translation with `blood-anything` (no LLM).** Follow
   `docs/blood-anything.md` exactly. Do not write the first Blood
   implementation by hand/LLM when the tool can translate the function.

   ```sh
   blood-anything --version
   blood --version
   node --version
   blood-anything doctor --build --language typescript --json   # actual source language
   blood-anything plan upstream/pi/<path> --function <name> --json
   ```

   Read the plan decision and risks. Then use a **fresh** private workspace
   `.ports/<pkg>-<module>`:

   - For `automatic`/`needs_types`: prepare reviewed argument cases, a
     `port_tests.blood` in namespace `replay`, and property rules where a
     contract invariant is stated; then run `blood-anything convert` with
     `--types` only if needed, plus `--cases`, `--tests`, `--props`, `--seed`
     (and `--int-range` only for an established contract). Inspect the
     generated `port.blood`, run `blood-anything brief`, `diff`, `gate` and
     `confidence`:

     ```sh
     blood-anything convert upstream/pi/<path> <function> .ports/<pkg>-<module> \
       --cases <reviewed-cases.json> --tests <port_tests.blood> \
       --props <rules.json> --seed <seed>
     blood-anything brief .ports/<pkg>-<module> --json
     blood-anything diff .ports/<pkg>-<module>
     blood-anything gate .ports/<pkg>-<module> --seed <seed> --count <count> --json
     blood-anything confidence .ports/<pkg>-<module> --json
     ```

   - For `manual`/`outside_contract`/`unreadable`: record the exact decision and
     reason in your report. If a pure function boundary can be split off, port
     that boundary with the tool. Otherwise scaffold with `blood-anything bridge`
     (use `--draft` only to preview supported syntax), add reviewed cases, run
     `blood-anything record`, implement `port.blood` only for the documented
     boundary, add `port_tests.blood`, and `gate`/`confidence` it. If the
     module requires effects, mutable objects/state, unsupported exceptions,
     floats/collections outside the reviewed contract, or a missing Blood
     feature, stop and report the smallest gap instead of faking a pass.

   `diff` is not a verdict; require `gate` PASS and a current `confidence`.
   On failure, inspect the first counterexample locally, use `shrink` if useful,
   fix `port.blood`, rerun the same seed **and count**, then a fresh seed. Never
   edit frozen inputs/answers/probes/tests or drop a probe. A new source
   baseline needs a new workspace. `.ports/` must never be staged or committed.

6. **LLM integration and check.** Read the upstream source in full next to the
   generated `port.blood` and gate evidence. Write the package files:
   - Map every upstream export and its Blood API: name, signature, visibility,
     error model (`fails {}` / `Option` / `?`), types (interfaces ->
     structs/enums, unions -> tagged enums, optional -> `Option`, arrays/maps/
     strings -> Blood types). Preserve control flow and edge cases (empty,
     malformed, error paths, ordering, limits, Unicode/string length,
     integer overflow and signed 32-bit wire range).
   - Keep the integrated function logically identical to the gated
     `.ports/<pkg>-<module>/port.blood`; if local integration changes any logic,
     update `port.blood` to match and rerun `diff`, `gate` (same seed/count, then
     a fresh seed) and `confidence` before proceeding. `port.blood` is a pure
     single-function harness (`pub fn port`), not the final package file: adapt
     the name/signature/namespace/file path to local conventions.
   - Declare `caps`/`deps` only if the module needs them; never widen a tool
     boundary silently (document any manual widening and why).

7. **Port the tests.** Move every upstream test case for the module into a
   sibling `*_tests.blood` with the same meaning; add edge cases the port makes
   visible (limits, ownership, error shapes, Unicode length, integer overflow).
   Keep tool native tests/properties in the gated workspace consistent. Do not
   delete a failing upstream case to get green; report it.

8. **Update the docs and add the claim file.** In the same change:
   - `claims/<pkg>-<module>.md`: copy `claims/TEMPLATE.md` and fill it in with
     the claim issue number (see `claims/README.md`).
   - `packages/<pkg>/MODULE.md`: upstream mapping table, behavior parity notes,
     deliberate divergences, test coverage (what is ported, what is not), and a
     **blood-anything evidence** section with: tool/Node/Blood versions, plan
     decision (`automatic`/`needs_types`/`manual`/`outside_contract` + reason),
     workspace name (path is ignored/private), exact commands, seed/count,
     recorded/fresh/near matched counts, `int_range` if restricted, native test
     and property counts, `confidence` status, uncovered behavior and any
     adaptation from generated `port.blood`. Do not commit `.ports/` or raw
     recordings/probes.
   - `packages/<pkg>/NOTICE`: add the upstream files adapted.
   - `PORTING.md`: update the status row/notes for the package.
   - `README.md`: update the summary when a milestone moved.
   - Do not write `BENCHMARKS.md` here; the post-merge benchmark prompt owns it.

9. **Verify.** From the task workspace root run, in order:

   ```sh
   blood-anything confidence .ports/<pkg>-<module> --json
   blood-anything gate .ports/<pkg>-<module> --seed <seed> --count <count> --json
   blood check
   blood lint
   blood test --engine vm
   blood test              # AOT; needs Clang 16+
   blood test --release    # optimised AOT
   ```

   Fix what fails (if the verified logic changes, re-sync `port.blood` and
   re-gate). Record the exact commands that ran and their pass/fail counts; if
   Clang is missing, say AOT and release were not run locally. Confirm `git
   status`/`jj status` (or `jj diff --git`) shows no `.ports/`, generated or
   ignored files staged/added.

10. **Stop for independent review — do not create a Git commit.** Describe the
    change in JJ with a draft subject/body if in a JJ repo (`jj describe -m ...`),
    or leave the change ready in the Git-only worktree. Do not push, do not open
    a PR, do not merge, and do not create a Git commit. The independent review
    (`prompts/review.md`) must PASS first; only after PASS is the single final
    Git commit created for human review. Opening the claim issue is the only
    remote write in this prompt.

11. **Report back** in this shape:
    - Claim issue number, task workspace path, bookmark/branch, change/commit
      ID (if any; no final Git commit yet).
    - `blood-anything` evidence: version, plan decision, commands, workspace,
      seed/count, gate verdict/counts, integer restrictions, native
      tests/properties, confidence, uncovered behavior.
    - Upstream file(s) mapped, Blood file(s) added or changed.
    - API mapping summary.
    - Deliberate divergences, each with its reason.
    - Tests: upstream cases ported / added / skipped (and why).
    - Commands run with results (which passed, which could not run).
    - Follow-ups discovered but out of scope.

## Stop conditions

- Module already claimed by an open `claim` issue: stop, report the issue.
- If you stop after claiming the module, comment why on the claim issue and
  close it so someone else can take it. Remove the task workspace/worktree and
  clean up its bookmark/branch if you created one.
- Missing `blood-anything`, Node 24+, Blood 0.0.25 or Clang: stop and report;
  do not silently replace the deterministic tool stage with a hand/LLM first
  pass.
- `plan` says `manual`/`outside_contract` and no safe pure boundary exists, or
  the source needs unsupported effects/state/exceptions or a missing Blood
  feature: stop and report the smallest gap.
- Unported dependency that cannot be included cleanly: stop, report the order.
- A tool gate fails for a reason outside this module or a check fails for a
  reason outside the module: report it; do not edit frozen evidence, weaken the
  gate, paper over it, or modify unrelated files.
- Do not mark the package "ported" in `PORTING.md` if only part of its upstream
  source is covered; write "Partial" and list what remains.
