# Blood Anything tool conventions and workflow

`blood-anything` is the deterministic, non-LLM translator used as the first pass of
every new port. Its upstream rules are defined by
<https://github.com/vincentkoc/blood-anything> (the project's documented CLI,
conversion contract and skill). This repository uses the Node CLI
(`@vincentkoc/blood-anything`) together with its own upstream-to-Blood porting
rules in [`PORTING.md`](../PORTING.md).

The workflow is deliberately split into two independent stages:

1. **Tool translation (no LLM):** run `blood-anything` to plan, translate,
   record, compile and gate the function. The generated `port.blood` and its
   gate verdict are the starting point; do not hand-translate or ask an LLM to
   write the first draft when the tool supports the function.
2. **LLM AI agent check:** an AI agent reviews and integrates the tool output
   against the upstream source, this repository's conventions, and the tool's
   documented limits. Only a PASS after this check approves the port
   (`docs/workflow.md`).

The tool produces evidence for sampled inputs, not a proof of equivalence. The
reviewer must still read the implementation. See
[Limits of the tool](#limits-of-the-tool).

## Prerequisites

- **Node.js 24+** for the `blood-anything` Node CLI (and for the upstream Node
  benchmark baseline).
- **`blood-anything` CLI**, installed from the scoped npm package
  `@vincentkoc/blood-anything` (the unscoped `blood-anything` package is
  unrelated). Record `blood-anything --version` in the module evidence. If it is
  missing, report it; do not silently replace the tool stage with a hand port.
  Local installation is optional but must be reported and used consistently:
  `npm install --ignore-scripts @vincentkoc/blood-anything` and then
  `./node_modules/.bin/blood-anything`.
- **Blood 0.0.25 (pinned for this repository).** CI installs 0.0.25 and every
  local check, gate and port evidence must use 0.0.25. Although `blood-anything`
  also supports Blood 0.0.19, 0.0.20, 0.0.21, 0.0.22, 0.0.26 and 0.0.28, do
  not use those versions in this repository; keep 0.0.25 first on `PATH`. Run
  `blood --version` before work and stop/report if it does not report 0.0.25.
  State the `blood --version` you ran.
- **Clang 16+** and the Blood standard library (`std-store`) for native builds
  and gates.
- Source runtimes only when the source language needs one: Python 3.11+ for
  Python, Node 24+ for JavaScript/TypeScript, Ruby 2.6+ for Ruby, Go 1.19+ for
  Go, or `rustc` 1.63+ for Rust. The upstream Pi source is TypeScript, so Node
  24+ is sufficient for it; Python/Go/Ruby/Rust are not needed for TypeScript
  modules.
- **Trusted code only.** Analysis (`plan`, `analyze`, `project`, `summary`) is
  static and does not execute project code. `convert`, `record`, `gate`,
  `challenge`, `fuzz`, `drift`, `bench` and the exported runner execute the
  original and/or native candidate without a sandbox. Keep workspaces private
  and use synthetic/upstream fixtures.

Check the toolchain before a conversion:

```sh
blood-anything --version
blood --version
blood-anything doctor --build --language typescript --json
```

## Supported contract

`blood-anything` reads source with bundled Tree-sitter grammars and translates
**pure, synchronous, deterministic functions** within its documented contract:

- One top-level function (or selected local helpers) with fixed positive arity
  and one result. For TypeScript, use a named exported function or arrow
  function with erasable types; otherwise supply `--types 'i64,bool->i64'`.
- Core scalar types: booleans, exact UTF-8 strings without NUL inputs, and
  signed 32-bit integers carried in Blood `i64`. Rust returns also accept one
  layer of `Option` or `Result` over those scalar payloads.
- The documented languages are Python, JavaScript, TypeScript, Ruby, Go, Rust,
  C and Bash. This repository's upstream modules are TypeScript, so use the
  TypeScript rules unless a different language is explicitly being ported.
- Exceptions, side effects, mutable objects/cross-call state, unsupported
  collections, dynamic dispatch, unsupported calls and many language-specific
  semantics are outside the automatic boundary. The CLI can describe some
  additional types (for example with explicit `--types`), but do not widen this
  repository's porting boundary without a reviewed plan and an explicit note in
  `MODULE.md`.
- The generated `port.blood` exposes `pub fn port(...)` and may contain only
  pure helpers: no namespace, entry point, `dbg()`, capabilities or FFI. It is a
  verification harness, not the final package file. The LLM agent maps it into
  the package's upstream-mirrored file, names, visibility, types and tests.

`plan` classifies each function as `automatic`, `needs_types`, `manual`,
`outside_contract` or `unreadable`. Treat `manual`/`outside_contract` as a real
boundary, not as permission to quietly hand-write the first pass:

- `automatic`: translate with `convert` into a fresh `.ports/` workspace.
- `needs_types`: supply a reviewed `--types` signature or reviewed cases, then
  use `convert`/`bridge`/`record`.
- `manual` or `outside_contract`: record the decision and reason. If a pure
  function boundary can be split out, port that boundary through the tool. If
  the module itself is outside the contract (for example structs/methods,
  streaming state, effects), use the tool's `bridge` scaffold plus a reviewed
  manual port, and document why in `MODULE.md` and the claim. Stop and report
  if the gap is a missing Blood feature or an unportable effect.

## Deterministic translation procedure (no LLM)

Use a **fresh** workspace under `.ports/` for each new baseline. `.ports/` is
private, ignored by Git, and never committed. Never edit frozen cases, expected
answers, `record.json`, `baseline.json`, probe files or native tests to make a
gate pass.

1. **Plan read-only.**

   ```sh
   blood-anything plan upstream/pi/<path> --function <name> --json
   ```

   Inspect the decision, risk flags, dependencies and `needs_types` detail.
   Also inspect the upstream function and its callers; discovery for languages
   other than Python is approximate.

2. **Choose reviewed inputs and an explicit contract.** Use reviewed argument
   arrays in a JSON file (`--cases`), or a trusted workload script
   (`--from-tests`) only for Python/JS/TS and only on trusted code. Cover both
   branches, thresholds, negatives, empty strings, Unicode and malformed cases
   where applicable. Add `--int-range LOW HIGH` only for an established input
   contract; a restricted domain must be reported. Native tests live in
   `port_tests.blood` in namespace `replay`; stated invariants can be frozen
   with `props`.

3. **Translate and record.**

   ```sh
   blood-anything convert upstream/pi/<path> <function> .ports/<pkg>-<module> \
     --types '<signature>' --cases <reviewed-cases.json> \
     --tests <port_tests.blood> --props <rules.json> --seed <seed>
   ```

   `--types` only fills in a missing/unannotated signature; it cannot replace a
   conflicting declared TypeScript type. `convert` records, translates,
   compiles and gates. For `manual` or pre-execution review, scaffold with
   `bridge` (use `--draft` only to preview supported syntax) and then run
   `record` and `gate`. Do not pass an LLM to `repair --cmd`; repairs are done
   by the LLM agent stage and re-gated here.

4. **Inspect and gate.**

   ```sh
   blood-anything brief .ports/<pkg>-<module> --json
   blood-anything diff .ports/<pkg>-<module>
   blood-anything gate .ports/<pkg>-<module> --seed <seed> --count <count> --json
   blood-anything confidence .ports/<pkg>-<module> --json
   ```

   `diff` is only a fast recorded-call check. Only a passing `gate` approves
   the candidate for the sampled input set. Read `gate.json` locally for exact
   groups, matched counts, `seed`, `count`, integer restrictions and the
   verifier/runner receipt. If a gate fails: inspect the first counterexample
   locally, fix `port.blood`, rerun the same seed and count, then a fresh seed.
   Use `shrink` before editing when helpful. Never remove a probe or edit the
   recording to force a pass. For a new source baseline, create a new workspace
   and review the difference; do not overwrite an old recording.

5. **Record the evidence summary.** Write the tool version, Blood/Node
   versions, plan decision, command, workspace name (path is ignored), seed/count,
   recorded/fresh/near matched counts, `int_range` if any, native test and
   property counts, `confidence` status, and uncovered behavior into the
   package `MODULE.md`. Do not commit `.ports/` or raw recordings/probes.

## LLM AI agent check (second stage)

The agent stage is not a substitute for the tool gate and must not be the
source of the first translation. It must:

1. Read the upstream source, generated `port.blood`, gate evidence and
   `MODULE.md` draft.
2. Check that the tool stage was really run with a fresh workspace, recorded
   seed/count and a passing gate; verify frozen inputs/answers/tests were not
   altered and that the `.ports/` workspace is not staged for commit.
3. Review parity with the upstream source: accepted/rejected inputs, error
   shapes, ordering, duplicate handling, limits, state machines, Unicode and
   string-length semantics, integer overflow and the signed 32-bit wire range.
   Any behavior outside the tool's sampled contract must be tested or listed
   as an intentional divergence with a reason.
4. Adapt the verified function into the repository layout: upstream-mirrored
   package path, snake_case file name, `pi_*` package name, upstream symbol
   names/signatures, `caps`/`deps`, error model and visibility. Keep the
   logic in `.ports/<...>/port.blood` identical to the integrated function (or
   re-sync it and rerun `diff`/`gate`/`confidence`) so the gate really covers
   what is merged.
5. Port every upstream test for the module into sibling `*_tests.blood` with
   the same meaning, add edge cases the port introduces, and update `NOTICE`,
   `MODULE.md`, `PORTING.md` and `README.md`.
6. Run the local checks: `blood-anything confidence ...`, `blood check`,
   `blood lint`, `blood test --engine vm`, and AOT/release tests where Clang is
   available. An independent fresh LLM review session uses
   [`prompts/review.md`](../prompts/review.md) and gives the PASS/NEEDS WORK
   verdict. A PASS approves the port for handoff; it is not permission to merge.

See also the Blood idioms from the tool's semantics guide (`blood-anything
toolchain guide list`, `blood guide std`, `blood show --docs SYM`): bindings
are mutable without `mut`, use `s.push(t)` for in-place string append, lengths
are methods (`s.len()` is UTF-8 bytes), prefer short `.Some(x)`/`.None`/
`.Ok(x)`/`.Err(e)` forms, avoid `dbg()` in pure ports and block comments, and
respect ownership/borrow rules.

## Limits of the tool

- A passing gate covers the recorded, fresh and nearby sampled inputs and any
  frozen properties. It does **not** prove correctness for every input or a
  formal equivalence proof.
- The gate assumes trusted code, a stable environment and a single writer.
  Fingerprints detect drift, not malicious rewrites; review the implementation.
- Integer inputs use a signed 32-bit wire domain even though Blood uses `i64`.
  Check intermediate overflow, JavaScript precision, Go/Rust fixed-width
  arithmetic and negative floor division/modulo explicitly.
- String length differs by source: Python/Ruby count code points, JS/TS count
  UTF-16 code units, Go/Rust byte length, and Rust `.chars().count()` counts
  Unicode scalars. Test multibyte and supplementary characters near each
  threshold.
- Unsupported results, exceptions, panics, side effects, out-of-domain values
  and stale/missing evidence block approval. Never turn a trap/panic into a
  declared error.
- Keep `.ports/` workspaces private and out of commits; shared reports must be
  sanitized (`blood-anything report DIR`) and never include raw input/answer
  data without authorization.

## Version control and handoff (JJ first)

This repository uses **Jujutsu (JJ) as the primary version control system**
when the checkout has `.jj/` (colocated with `.git/`). All work-in-progress
snapshots, descriptions, splits, squashes, rebases and bookmarks stay in JJ;
do not create Git commits while porting or reviewing.

- Start each task from the clean main workspace in a separate JJ workspace (or
  the equivalent task workspace) on a task bookmark
  (`port/<pkg>/<module>`, `bench/<pkg>/<module>`, `chore/<name>`). The main
  workspace stays on `main` and clean. Never use raw git write commands in a
  JJ repository except the controlled final handoff below.
- Use `jj status`, `jj diff --git`, `jj describe -m`, `jj new`, `jj squash`,
  `jj rebase`, `jj absorb` and `jj bookmark` during the task. Always pass
  `--no-pager`. Use `jj undo` / `jj op restore` for recovery.
- This repository now has a colocated JJ repository (`.jj/` alongside `.git/`).
  A fresh Git clone can enable the same setup with `jj git init --colocate`.
  On Windows checkouts where `core.autocrlf=true` and nested `.gitattributes`
  rules produce CRLF working files, also set
  `jj config set --repo working-copy.eol-conversion input` so JJ normalizes
  CRLF on snapshot without rewriting the Git working tree. If a checkout has no
  `.jj/` yet, use the temporary Git-only fallback (linked task worktree, no
  edits in main) until colocation is enabled; do not rewrite history on your
  own during a port.
- **Final Git commit only at the end.** After the LLM review gives PASS (port
  approved), create exactly one final Git commit on the task branch for human
  review. In a colocated JJ repo, first confirm the change is in JJ, export the
  Git side (`jj git export`), create/confirm the commit on the task branch,
  then `jj git import` (or any jj command) and verify with `jj st`. Follow the
  repository commit subject/body conventions and `Refs #<claim issue>`.
- **Human review before merge.** The agent never merges, enables auto-merge, or
  pushes/opens a PR without explicit human approval. After human review (and
  CI green for a PR), the human or an explicitly authorized agent may squash
  exactly one commit into `main`; update the main workspace only by
  fast-forwarding `main`, never by copying files. Then remove the task
  workspace/worktree and branch/bookmark. Abandoned work: comment on the claim
  issue, close it, and remove the task workspace/worktree.
