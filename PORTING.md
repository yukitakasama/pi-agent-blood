# Porting map and workflow

Upstream source: [`earendil-works/pi`](https://github.com/earendil-works/pi),
snapshot at commit `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4` in
`upstream/pi/` (all packages version 1.12.0). Treat `upstream/pi/` as read-only
reference; all ported code lives under `packages/`.

## Package status

| Upstream package | Upstream path | Blood package | Blood path | Status |
|---|---|---|---|---|
| `@earendil-works/pi-ai` | `upstream/pi/packages/ai` | `pi_ai` | `packages/ai` | **Partial** — `src/utils/json-parse.ts` (completed-call parser only), `src/utils/streaming-json.ts` (`StreamingJsonParser`, `ToolCallArgumentsStream`), and `src/utils/sse.ts` ported; `parseStreamingJson`/partial-json and the rest of pi-ai pending |
| `@earendil-works/pi-agent-core` | `upstream/pi/packages/agent` | `pi_agent` (reserved) | `packages/agent` | Not started |
| `@earendil-works/pi-tui` | `upstream/pi/packages/tui` | `pi_tui` (reserved) | `packages/tui` | Not started |
| `@earendil-works/pi-coding-agent` | `upstream/pi/packages/coding-agent` | `pi_coding_agent` (reserved) | `packages/coding-agent` | Not started |
| `@earendil-works/pi-codemode` | `upstream/pi/packages/codemode` | `pi_codemode` (reserved) | `packages/codemode` | Not started |
| `@earendil-works/pi-durable` | `upstream/pi/packages/durable` | `pi_durable` (reserved) | `packages/durable` | Not started |
| `@earendil-works/pi-env` | `upstream/pi/packages/env` | `pi_env` (reserved) | `packages/env` | Not started |
| `@earendil-works/pi-evals` | `upstream/pi/packages/evals` | `pi_evals` (reserved) | `packages/evals` | Not started |
| `@earendil-works/pi-mcp` | `upstream/pi/packages/mcp` | `pi_mcp` (reserved) | `packages/mcp` | Not started |
| `@earendil-works/pi-schema` | `upstream/pi/packages/schema` | `pi_schema` (reserved) | `packages/schema` | Not started |
| `@earendil-works/pi-telemetry` | `upstream/pi/packages/telemetry` | `pi_telemetry` | `packages/telemetry` | **Partial** — `src/render.ts` ported (`render_trace`) plus the stored-span data types from `src/index.ts`; the rest of telemetry pending |
| `@earendil-works/chord` | `upstream/pi/packages/chord` | `pi_chord` (reserved) | `packages/chord` | Not started |
| Pi apps (`roam`, `roam-mac`, `roam-windows`) | `upstream/pi/apps/*` | — | — | Not started |

All packages are currently listed as one upstream baseline; the next package
directory is created only when its port begins. "Reserved" names are the
intended Blood package names, not existing code.

## Suggested order

Upstream's own build order (root `package.json`) gives the module dependency
order:

1. `telemetry`
2. `schema`
3. `chord`
4. `tui`
5. `codemode`
6. `mcp`
7. `ai` (finish what is left: `parseStreamingJson`/partial-json, types, models, providers, ...)
8. `durable`
9. `env`
10. `agent`
11. `coding-agent`

`evals` and the `apps/*` GUI applications come last and may stay in separate
repositories until the core packages exist.

## Lifecycle and prompts

Each module follows the same lifecycle; the prompts live in `prompts/`:

1. `prompts/port-module.md` - port one module, run the checks, commit locally
   (no push).
2. `prompts/review.md` - fresh-session read-only review against `upstream/pi/`;
   only a PASS may be pushed and opened as a PR.
3. `prompts/benchmark.md` - after the PR is merged, compare the module with
   upstream on Node and record the result.

Gates and commit rules: `CONTRIBUTING.md` and `docs/workflow.md`; benchmark
conventions: `docs/benchmarking.md`.

## Conventions

- **Workspace:** `workspace.blood` lists `packages/*`; a directory becomes a
  workspace member when it contains a `package.blood`. Start ported packages
  with the exact upstream directory name under `packages/` (e.g.
  `upstream/pi/packages/coding-agent` -> `packages/coding-agent`).
- **Names:** Blood package name is `pi_` plus the upstream directory name with
  `-` replaced by `_` (`ai` -> `pi_ai`, which is already in use;
  `coding-agent` -> `pi_coding_agent`).
- **Files:** mirror the upstream relative path under `src/`, with `.blood`
  extension and snake_case (`packages/ai/src/utils/json_parse.blood` ports
  `packages/ai/src/utils/json-parse.ts`). Subfolders keep the package namespace.
- **Tests:** port upstream tests into sibling `<file>_tests.blood` files and
  keep fixture data aligned with upstream. Record which upstream cases were
  ported and where coverage differs.
- **Documents per package:** `MODULE.md` (upstream mapping + deliberate
  divergences), `BENCHMARKS.md` when a benchmark exists, `NOTICE` for adapted
  upstream files, and a package `README.md` when useful.
- **Dependencies:** add workspace deps via `package.blood` `deps` with
  `.Path` / workspace names as Blood requires; do not port Node-specific
dependencies (npm packages, Node built-ins) directly — find or write Blood
  equivalents and document gaps.
- **Capabilities:** each ported package must declare its `caps`; pure packages
  such as `pi_ai` use `caps: []`.
- **Snapshot:** never edit `upstream/pi/`. Refresh it as described in
  `upstream/README.md` and update this table's baseline hash.

## Verification checklist per module

From the repository root:

```sh
blood check
blood lint
blood test --engine vm   # no Clang needed; runs all workspace tests
blood test               # AOT tests; requires Clang 16+
blood test --release     # optimised AOT tests
```

CI runs all of these on `ubuntu-latest` with Blood 0.0.25
(`.github/workflows/ci.yml`). Update `PORTING.md` status and the root
`README.md` summary when a package reaches a new milestone; benchmarks are
recorded separately as described in `docs/benchmarking.md`.
