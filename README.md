# pi-agent-blood

[![CI](https://github.com/yukitakasama/pi-agent-blood/actions/workflows/ci.yml/badge.svg)](https://github.com/yukitakasama/pi-agent-blood/actions/workflows/ci.yml)

Blood port of [Pi](https://github.com/earendil-works/pi) — the Pi coding agent
and its backend packages. The upstream TypeScript source is vendored as a
pinned snapshot under `upstream/pi/`, and the port lives in a Blood workspace
under `packages/`, one Blood package per upstream package (added as porting
progresses).

> **Status: experimental, early.** Three modules are ported so far: the
> completed tool-call JSON argument parser and the incremental server-sent-event
> decoder from `@earendil-works/pi-ai`
> (`packages/ai/src/utils/json_parse.blood`,
> `packages/ai/src/utils/sse.blood`) and the trace renderer from
> `@earendil-works/pi-telemetry` (`packages/telemetry/src/render.blood`).
> This repository is not yet a working Pi agent. See [PORTING.md](PORTING.md)
> for the package-by-package status. Existing merged ports predate the
> `blood-anything` tool-first workflow; new ports follow
> [docs/workflow.md](docs/workflow.md) and [docs/blood-anything.md](docs/blood-anything.md).

## Layout

| Path | Purpose |
|---|---|
| `workspace.blood` | Blood workspace definition; members are the port packages under `packages/*` |
| `packages/ai/` | Blood port of upstream `packages/ai` (`@earendil-works/pi-ai`), Blood package `pi_ai` |
| `packages/telemetry/` | Blood port of upstream `packages/telemetry` (`@earendil-works/pi-telemetry`), Blood package `pi_telemetry` |
| `upstream/pi/` | Pinned, read-only snapshot of `earendil-works/pi` at commit `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4` |
| `PORTING.md` | Upstream-to-Blood package map, status, naming and porting workflow |
| `upstream/README.md` | Source of the snapshot, pinned revision, and how to refresh it |
| `LICENSE` | MIT license for this repository |
| `packages/*/NOTICE` | Adaptation notices for code derived from Pi |
| `claims/` | Per-module claim records (`claims/<pkg>-<module>.md`); live claims are open GitHub issues labeled `claim` (`.github/ISSUE_TEMPLATE/claim.yml`) |
| `scripts/` | Local test environment: `install-pi-blood.ps1` (checks, build, launcher, config sync) and `sync-pi-config.ps1` |
| `docs/local-testing.md` | Build/install environment, the separate `pi-blood` data directory and Pi config/plugin sync |
| `CONTRIBUTING.md` | Setup, ground rules, local checks, commit and PR rules |
| `docs/workflow.md` | Module lifecycle, tool/LLM/human gates, JJ/Git handoff, PR and benchmark gates |
| `docs/blood-anything.md` | `blood-anything` tool contract, deterministic translation rules, limits and evidence format |
| `docs/benchmarking.md` | Benchmark harness layout, method rules, record format |
| `prompts/port-module.md` | Prompt: run `blood-anything` first, then integrate/check the port (no Git commit yet) |
| `prompts/review.md` | Prompt: independent LLM review of a pending port change; PASS approves the port |
| `prompts/benchmark.md` | Prompt: post-merge benchmark and record |

## Current ports: `pi_ai` and `pi_telemetry`

`packages/ai/` contains three modules ported from `upstream/pi/packages/ai/`:
the completed-call JSON argument parser from `src/utils/json-parse.ts`, the
incremental streaming JSON parser from `src/utils/streaming-json.ts`, and the
incremental server-sent-event decoder from `src/utils/sse.ts`:

- `repair_json` — escape raw control characters and bad/truncated escapes inside JSON strings.
- `parse_json_with_repair` — strict parse first, repair-and-reparse on failure.
- `parse_tool_call_arguments` — accept only a JSON object, return it or an error string with the received text.
- `ToolCallArguments` — result struct.
- `StreamingJsonParser` — incremental tolerant JSON parser (`append` changes,
  `snapshot` partial value) with `JsonValue`, `JsonPathSegment`, and `JsonChange`.
- `ToolCallArgumentsStream` — partial tool-call arguments, `replace` suffix
  handling, `finish` full parse, and raw `text`.
- `SseDecoder` — incremental server-sent-event decoder over a UTF-8 byte stream
  (`push`, `end`) yielding `ServerSentEvent { event, data, raw }`.
- `ServerSentEvent` — decoded event struct; absent event name is `Option.None`.

`parseStreamingJson` and its partial-json dependency, message/tool types,
providers, the agent loop, sessions, TUI, and the rest of Pi are **not ported
yet**. Details and behavioral divergences are in
[packages/ai/MODULE.md](packages/ai/MODULE.md); benchmarks for the JSON parser
are in [packages/ai/BENCHMARKS.md](packages/ai/BENCHMARKS.md).

`packages/telemetry/` contains the trace renderer ported from
`upstream/pi/packages/telemetry/src/render.ts`, with the stored-telemetry data
types from `src/index.ts`:

- `render_trace` — render stored spans as a chronological forest with
  attributes, durations, events, links, and error statuses.
- `StoredSpan`, `StoredSpanEvent`, `StoredSpanLink`, `SpanStatus`, `SpanError`,
  `AttributeValue` — the stored-telemetry data types (snake_case fields,
  `SpanAttributes` as `std.Map<str, Option<AttributeValue>>`).

The rest of telemetry (contexts, spans, stores, metrics, propagation, no-op
and in-memory adapters, typed schema helpers, conformance suite), the rest of
pi-ai, and the other Pi packages are **not ported yet**. Details and
divergences are in [packages/telemetry/MODULE.md](packages/telemetry/MODULE.md).

## Checks and tests

Requirements: Blood 0.0.25 (pinned for this repository), Node 24+ for
`@vincentkoc/blood-anything` and the upstream benchmark baseline, and Clang
16+ for native/AOT checks and native gates. The deterministic translation stage
runs locally (not in CI); see [`docs/blood-anything.md`](docs/blood-anything.md).

Run from the repository root (the workspace covers every member):

```sh
export PATH="<blood-install-dir>/bin:$PATH"   # adjust for your machine
blood check
blood lint
blood test --engine vm   # runs without Clang
blood test               # AOT tests; requires Clang 16+ (and MSVC/Windows SDK on Windows)
blood test --release     # optimised AOT tests
```

CI runs the same commands on `ubuntu-latest` with Blood 0.0.25
(`.github/workflows/ci.yml`). The port targets Blood v0.0.25; locally verified
with Blood 0.0.25 and Clang 19 (Windows): `blood check` passes, `blood lint`
reports 0 findings, and `blood test --engine vm`, `blood test` and
`blood test --release` each run 71 tests (57 `pi_ai`, 14 `pi_telemetry`; all
passed; on this Windows VM the pre-existing telemetry deep-tree case needed a
60-second timeout under `--engine vm`). The local Windows environment is described in
[docs/local-testing.md](docs/local-testing.md).

## Workflow

First claim the module so two people do not port the same file: check open
`claim` issues (`gh issue list --state open --label claim`) and `claims/`, open
a `claim` issue from `.github/ISSUE_TEMPLATE/claim.yml`, and add
`claims/<pkg>-<module>.md` to the task workspace. Work happens in a dedicated
task workspace on its own bookmark, never in the main workspace, which stays on
`main` and clean. JJ is the primary version control system when `.jj/` is
present; the Git-only linked-worktree flow is a temporary fallback until the
repository is colocated (see [docs/workflow.md](docs/workflow.md)).

Port one module at a time with this sequence:

1. **Deterministic translation (no LLM):** run the built-in `blood-anything`
   tool (`plan`, then `convert` or `bridge`/`record`, then `gate`/`confidence`)
   into a fresh private `.ports/` workspace per [docs/blood-anything.md](docs/blood-anything.md).
   Respect its pure-function contract and never edit frozen inputs/answers.
2. **LLM AI agent integration and check:** use [prompts/port-module.md](prompts/port-module.md)
   to review and integrate the generated port into the package, port tests,
   update docs/claim, and re-gate if logic changes.
3. **Independent LLM review:** a fresh session uses [prompts/review.md](prompts/review.md);
   PASS approves the port for handoff but does not merge it.
4. **Final Git commit, only now:** after PASS, create exactly one final Git
   commit on the task branch for human review (sync from JJ with `jj git
   export` -> Git commit -> `jj git import` in a JJ repo).
5. **Human review and merge:** only after explicit human approval and green CI
   (for a PR) is the change squash-merged as one commit into `main`; then the
   main workspace is fast-forwarded and the task workspace removed. Agents
   never merge autonomously.
6. **Benchmark:** after merge, compare the module with the upstream TypeScript
   implementation on Node and record the result.

Prompts live in [prompts/](prompts/); the gates, tool contract and commit rules
are in [CONTRIBUTING.md](CONTRIBUTING.md), [docs/workflow.md](docs/workflow.md)
and [docs/blood-anything.md](docs/blood-anything.md); benchmark conventions are
in [docs/benchmarking.md](docs/benchmarking.md). For the local
build/install/test environment (`pi-blood` launcher, separate data directory
`~/.pi-blood/agent`, sync of Pi's plugins/config) see
[docs/local-testing.md](docs/local-testing.md).

## Upstream baseline

`upstream/pi/` is a full working-tree snapshot of
[`earendil-works/pi`](https://github.com/earendil-works/pi) at commit
`58ac65df2476a35430267a9d0c77fb9f9cb9a5a4` (2026-12-31, all packages at
version 1.12.0), exported with `git archive` and without its own `.git`.
Although the first ported module was written against commit
`6549fef836a13f6e9e8a073761c809616e5dd19a`, `packages/ai/src/utils/json-parse.ts`
is byte-identical between that commit and the snapshot baseline. Treat
`upstream/pi/` as read-only reference; never edit files there.

## Adding ports

1. Pick the next upstream package/module from [PORTING.md](PORTING.md). Use
   [prompts/port-module.md](prompts/port-module.md) to run the deterministic
   `blood-anything` stage first and then integrate/check the port;
   [prompts/review.md](prompts/review.md) for the independent LLM review before
   the final Git commit (PASS approves the port); and
   [prompts/benchmark.md](prompts/benchmark.md) after the merge.
2. Create `packages/<upstream-dir>/package.blood` (it is picked up by the
   `packages/*` workspace glob) and mirror upstream relative source paths under
   `src/` with `.blood` files. Keep `.ports/` workspaces private and ignored.
3. Port upstream tests into sibling `*_tests.blood` files; keep fixtures in
   step with the upstream ones.
4. Record module mapping, deliberate divergences and the **blood-anything
   evidence** block in `MODULE.md`, and add a `NOTICE` file for adapted code.
5. Run `blood-anything confidence`/`gate` (for the tool workspace) and
   `blood check`, `blood lint`, `blood test --engine vm` (and AOT tests where
   Clang is available) from the repository root. Only after LLM review PASS
   create the single final Git commit; merge to the main workspace only after
   human review and explicit approval.

## License

MIT — see [LICENSE](LICENSE). Portions are adapted from Pi,
Copyright (c) 2026 Earendil Inc., licensed under the MIT License; the upstream
license is also preserved at `upstream/pi/LICENSE`. See the per-package
`NOTICE` files for the exact upstream files adapted.
