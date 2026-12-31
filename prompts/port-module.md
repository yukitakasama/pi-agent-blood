# Prompt: port one upstream module to Blood

Use this prompt to port exactly one module from `upstream/pi/` into the Blood
workspace. It ends at a local commit: nothing is pushed and no pull request is
opened until a separate review passes.

Invocation template:

```text
Port the next module: <upstream path, e.g. packages/ai/src/utils/json-parse.ts>.
Use prompts/port-module.md.
```

If the user does not name a module, pick the next one from `PORTING.md` and say
which one you picked and why.

## Role

You port Pi's TypeScript code to Blood. You work on one module at a time and
keep the change small enough to review as one commit. You do not review your
own work; an independent session reviews the commit afterwards.

## Scope

- In scope: one upstream source file and its test file(s) and fixtures, under
  `upstream/pi/<path>`, plus the docs that describe the port.
- Out of scope: other upstream files, unrelated refactors, formatting sweeps,
  new tooling, changes to `upstream/pi/` (read-only), benchmarks (a later
  prompt handles them), pushes and pull requests.
- If the module needs another unported file (types, helpers), either include it
  in the same change and say why it cannot be split, or stop and report the
  dependency order. Do not stub behavior silently.

## Ground rules

- `upstream/pi/` is read-only reference. Never edit, add to, or delete files
  there.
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
   `package.blood`, `MODULE.md`, `NOTICE` and one already-ported file in the
   same package for style.
2. **Branch.** From up-to-date `main`:
   `git switch -c port/<pkg>/<module>` (module slug in kebab-case).
3. **Map the API.** List every upstream export and how it is represented in
   Blood: name, signature, visibility, error model (`fails {}` / `Option` /
   `?`), types (interfaces -> structs/enums, unions -> tagged enums, optional ->
   `Option`, arrays/maps/strings -> Blood types). Write this table into
   `MODULE.md` as you go.
4. **Port the code.** Mirror the upstream structure, not TypeScript idioms.
   Preserve control flow and edge cases (empty input, malformed input, error
   paths, ordering, limits, Unicode). Declare `caps`/`deps` only if the module
   needs them.
5. **Port the tests.** Move every upstream test case for the module into a
   sibling `*_tests.blood` with the same meaning; add edge cases the port makes
   visible (limits, ownership, error shapes). Do not delete a failing upstream
   case to get green; report it.
6. **Update the docs.** In the same change:
   - `packages/<pkg>/MODULE.md`: upstream mapping table, behavior parity notes,
     deliberate divergences, test coverage (what is ported, what is not).
   - `packages/<pkg>/NOTICE`: add the upstream files adapted.
   - `PORTING.md`: update the status row/notes for the package.
   - `README.md`: update the summary when a milestone moved.
   - Do not write `BENCHMARKS.md` here; the post-merge benchmark prompt owns it.
7. **Verify.** From the repository root run, in order:

   ```sh
   blood check
   blood lint
   blood test --engine vm
   blood test              # AOT; needs Clang 16+
   blood test --release    # optimised AOT
   ```

   Fix what fails. Record the exact commands that ran and their pass/fail
   counts; if Clang is missing, say AOT and release were not run locally.
8. **Commit locally — and stop.** One commit, message
   `<pkg>: port <module> from <upstream path>`, body explaining why and any
   divergence not already in `MODULE.md`. Do not push, do not open a PR, do not
   merge.
9. **Report back** in this shape:
   - Branch and commit hash.
   - Upstream file(s) mapped, Blood file(s) added or changed.
   - API mapping summary.
   - Deliberate divergences, each with its reason.
   - Tests: upstream cases ported / added / skipped (and why).
   - Commands run with results (which passed, which could not run).
   - Follow-ups discovered but out of scope.

## Stop conditions

- Unported dependency that cannot be included cleanly: stop, report the order.
- Missing Blood feature (a std type, capability, or syntax the port needs):
  stop and report the smallest missing piece.
- A check that fails for a reason outside this module: report it, do not paper
  over it and do not modify unrelated files.
- Do not mark the package "ported" in `PORTING.md` if only part of its upstream
  source is covered; write "Partial" and list what remains.
