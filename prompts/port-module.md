# Prompt: port one upstream module to Blood

Use this prompt to port exactly one module from `upstream/pi/` into the Blood
workspace. It starts by claiming the module with a GitHub issue, develops in a
new linked worktree (never in the main worktree), and ends at a local commit:
nothing is pushed and no pull request is opened until a separate review passes.

Invocation template:

```text
Port the next module: <upstream path, e.g. packages/ai/src/utils/json-parse.ts>.
Use prompts/port-module.md.
```

If the user does not name a module, pick the next unclaimed one from
`PORTING.md` (see step 2) and say which one you picked and why.

## Role

You port Pi's TypeScript code to Blood. You work on one module at a time and
keep the change small enough to review as one commit. You do not review your
own work; an independent session reviews the commit afterwards. You coordinate
with other people through claim issues and never take a module someone else
holds.

## Scope

- In scope: one upstream source file and its test file(s) and fixtures, under
  `upstream/pi/<path>`, plus the docs that describe the port and its claim file.
- Out of scope: other upstream files, unrelated refactors, formatting sweeps,
  new tooling, changes to `upstream/pi/` (read-only), benchmarks (a later
  prompt handles them), pushes and pull requests.
- If the module needs another unported file (types, helpers), either include it
  in the same change and say why it cannot be split, or stop and report the
  dependency order. Do not stub behavior silently.

## Ground rules

- `upstream/pi/` is read-only reference. Never edit, add to, or delete files
  there.
- One module, one claim. Open the claim issue before writing code, and never
  pick a module that has an open `claim` issue already.
- Never develop in the main worktree: it stays on `main` and clean. Create a
  linked worktree for this task as described in step 4; do all edits, checks
  and commits there.
- Follow `PORTING.md`: package directory equals the upstream package directory
  under `packages/`, Blood package name `pi_<dir>` with `-` -> `_`, source
  mirroring the upstream relative path under `src/` with snake_case `.blood`
  names, upstream tests in a sibling `<name>_tests.blood`.
- Target Blood 0.0.25 (CI installs it). State the local `blood --version` you
  ran. If local tooling is older, note any command you could not run.
- No Node/npm dependencies in ported code. If the upstream module needs a
  runtime capability Blood does not have, stop and report it; do not fake it.
- Keep deliberate divergences few and documented with their reason in
  `MODULE.md`. Prefer faithful behavior over a nicer Blood API, unless the
  divergence is forced by Blood's type system; then say exactly what is forced.

## Procedure

1. **Read first.** Read the upstream module in full: source, its tests, its
   fixtures, and the types/helpers it imports. Read `PORTING.md`, the package's
   `package.blood`, `MODULE.md`, `NOTICE`, `claims/README.md` and one
   already-ported file in the same package for style.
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
3. **Claim it.** Open a claim issue before writing code:

   ```sh
   gh issue create --label claim --title "claim: <pkg>/<module>" --body-file <body-file>
   ```

   Title format: `claim: <pkg>/<module>`, with the same `<pkg>`/`<module>` slugs
   as the branch (for example `claim: ai/streaming-json-parser`). Body: the
   fields of `.github/ISSUE_TEMPLATE/claim.yml` - Kind (`port`), Upstream path,
   Blood target, Owner (GitHub handle, or the agent/session name if the user
   does not want it under theirs), Branch, Scope and notes. Keep the issue
   number: the PR body must say `Closes #<issue>`. If `gh` is missing or
   unauthenticated, stop and report it; do not port a module you could not
   claim.
4. **Worktree and branch.** In the main worktree make sure `main` is
   up to date, then create a linked worktree on a new branch and move into it
   (module slug in kebab-case; the directory is a sibling of the main worktree):

   ```sh
   git fetch origin
   git switch main && git pull --ff-only
   git worktree add ../pi-agent-blood-port-<pkg>-<module> -b port/<pkg>/<module> main
   cd ../pi-agent-blood-port-<pkg>-<module>
   ```

   Every step below runs in this worktree. The main worktree stays on `main`
   and is not touched again until this change is merged.
5. **Map the API.** List every upstream export and how it is represented in
   Blood: name, signature, visibility, error model (`fails {}` / `Option` /
   `?`), types (interfaces -> structs/enums, unions -> tagged enums, optional ->
   `Option`, arrays/maps/strings -> Blood types). Write this table into
   `MODULE.md` as you go.
6. **Port the code.** Mirror the upstream structure, not TypeScript idioms.
   Preserve control flow and edge cases (empty input, malformed input, error
   paths, ordering, limits, Unicode). Declare `caps`/`deps` only if the module
   needs them.
7. **Port the tests.** Move every upstream test case for the module into a
   sibling `*_tests.blood` with the same meaning; add edge cases the port makes
   visible (limits, ownership, error shapes). Do not delete a failing upstream
   case to get green; report it.
8. **Update the docs and add the claim file.** In the same change:
   - `claims/<pkg>-<module>.md`: copy `claims/TEMPLATE.md` and fill it in with
     the claim issue number (see `claims/README.md`).
   - `packages/<pkg>/MODULE.md`: upstream mapping table, behavior parity notes,
     deliberate divergences, test coverage (what is ported, what is not).
   - `packages/<pkg>/NOTICE`: add the upstream files adapted.
   - `PORTING.md`: update the status row/notes for the package.
   - `README.md`: update the summary when a milestone moved.
   - Do not write `BENCHMARKS.md` here; the post-merge benchmark prompt owns it.
9. **Verify.** From the worktree root run, in order:

   ```sh
   blood check
   blood lint
   blood test --engine vm
   blood test              # AOT; needs Clang 16+
   blood test --release    # optimised AOT
   ```

   Fix what fails. Record the exact commands that ran and their pass/fail
   counts; if Clang is missing, say AOT and release were not run locally.
10. **Commit locally - and stop.** One commit, message
    `<pkg>: port <module> from <upstream path>`, body explaining why, any
    divergence not already in `MODULE.md`, and `Refs #<claim issue>`. Do not
    push, do not open a PR, do not merge. Opening the claim issue is the only
    remote write in this prompt.
11. **Report back** in this shape:
    - Claim issue number, worktree path, branch, commit hash.
    - Upstream file(s) mapped, Blood file(s) added or changed.
    - API mapping summary.
    - Deliberate divergences, each with its reason.
    - Tests: upstream cases ported / added / skipped (and why).
    - Commands run with results (which passed, which could not run).
    - Follow-ups discovered but out of scope.

## Stop conditions

- Module already claimed by an open `claim` issue: stop, report the issue.
- If you stop after claiming the module, comment why on the claim issue and
  close it so someone else can take it. Remove the task worktree and delete its
  branch if you created one.
- Unported dependency that cannot be included cleanly: stop, report the order.
- Missing Blood feature (a std type, capability, or syntax the port needs):
  stop and report the smallest missing piece.
- A check that fails for a reason outside this module: report it, do not paper
  over it and do not modify unrelated files.
- Do not mark the package "ported" in `PORTING.md` if only part of its upstream
  source is covered; write "Partial" and list what remains.
