# Benchmark conventions

A benchmark compares one ported module's Blood implementation with the upstream
TypeScript implementation running on Node. It answers "how much faster is the
port, and under what caveats", not a general claim about Blood or Pi.

Run it only after the module's change has passed human review and been merged
into the main workspace (stage 6 in `docs/workflow.md`), with
`prompts/benchmark.md`. Benchmarks are not part of CI.

## Harness layout

Per package, under `packages/<pkg>/bench/`:

| Path | Purpose |
|---|---|
| `fixtures/` | Input files used by both runtimes; committed |
| `fixtures.blood` | The same bytes embedded for the Blood bench functions |
| `fixtures/manifest.json` | Size and SHA-256 of each fixture |
| `generate.mjs` | Deterministic fixture generator (`node bench/generate.mjs`) |
| `bench.blood` | `bench_*` functions run by `blood bench` |
| `node/package.json`, `node/package-lock.json` | Pinned upstream baseline package |
| `node/run.mjs` | Node runner for the upstream implementation |
| `results/` | Raw outputs: `blood.json`, `blood.stderr.txt`, `node.json`, `node.stderr.txt` |

`packages/ai/bench/` is the reference implementation of this layout. When a
package has more than one benchmarked module, the first module keeps the
`bench/` layout above and each additional module uses `bench/<module>/` with
the same layout (for example `packages/ai/bench/sse/`).

## Method rules

- **Same inputs.** Both runtimes read the identical fixture bytes. Regenerate
  with `generate.mjs` and check `manifest.json` before committing.
- **Same work.** One workload is one call to the same logical function with the
  same input, and a checksum or sink so the work cannot be optimized away.
  Calibrate Node's batch to about 50 ms; use 5 warmup batches and 31 timed
  batches with `performance.now()`. On Blood use `blood bench --samples 31` and
  keep its JSON report.
- **Same CPU.** Pin both sides to one core where the OS allows it
  (`taskset -c <cpu>` on Linux). Record the core and what is unknown (frequency
  scaling, governors, proot).
- **Statistics.** Report p50 and p95. Throughput is decimal MB/s from p50 and
  the fixture size. Speedup is upstream p50 / Blood p50 for the same workload.
- **Repeat.** Run each side more than once and keep one matched pair. If the
  direction of the result changes between runs, report that instead of a single
  ratio.
- **Pin versions.** Blood version, Node/V8 version, upstream package version
  and source commit, OS/kernel, CPU model and core count, UTC date.

## Recording

Each package keeps one `BENCHMARKS.md` with these sections, in order:

1. **Environment and versions** — machine, OS/kernel, runtime versions, date,
   CPU pinning.
2. **Commands** — the exact commands that produced the raw files, runnable from
   the package directory.
3. **Method** — iterations, warmup, samples, what is timed, how throughput and
   speedup are computed, and any asymmetry between the two sides.
4. **Workloads** — fixture name, bytes, purpose.
5. **Results** — one row per workload: bytes, Blood p50/p95, Blood MB/s, Node
   p50/p95, Node MB/s, p50 speedup.
6. **What this comparison does and does not mean** — value-model differences,
   forced copies, what the benchmark leaves out (streaming, real providers, the
   whole agent).

Raw outputs are committed under `bench/results/` and are the source of every
number in the table. Never edit a number without its raw file; never
extrapolate or average across runs without saying so.

## When a benchmark is required

Optional per module, but expected for parsing, serialization, encoding, and any
hot loop with an upstream counterpart. Skip it for one-line helpers and glue
code; say so in the PR instead of leaving a silent gap.
