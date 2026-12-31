# Benchmarks

Completed tool-call argument parsing: Blood port vs the upstream TypeScript
implementation running on Node. This is a module-level microbenchmark, not a
measurement of the whole Pi agent or of a provider/model call.

## Environment and versions

- Device: Android phone, 8 ARM64 cores in `lscpu`:
  1x Cortex-X925 (max 3.73 GHz), 3x Cortex-X4 (max 3.30 GHz),
  4x Cortex-A720 (max 2.40 GHz). 11 GiB RAM.
- OS: Ubuntu 24.04 in proot on Android; kernel
  `6.6.118-android15-8-g9bc34d5b0c79-abogki537459655-4k`.
- Blood: `blood 0.0.25 (#39b35b9a, store vintage #e480e909)`.
  Benchmarks ran through `blood bench`, which builds and runs the package's
  `bench_*` functions (not `blood test`).
- Node: v24.22.3, V8 `13.6.233.17-node.63`, npm 11.19.1.
- Upstream baseline: `@earendil-works/pi-ai` **1.12.0**, pinned in
  `bench/node/package.json` and `bench/node/package-lock.json`; source commit
  `6549fef836a13f6e9e8a073761c809616e5dd19a`. The runner imports
  `repairJson`, `parseJsonWithRepair`, and `parseToolCallArguments` from
  `@earendil-works/pi-ai/utils/json-parse`.
- Run time: 2026-12-30, around 15:09-15:10 UTC.

Both runtimes were pinned to CPU 7 with `taskset -c 7`. This phone exposes
dynamic frequency scaling and the proot environment has no reliable performance
governor; the absolute numbers vary between runs. The table is one pinned pair
of runs, and the speedup is the ratio of medians in that pair, not a confidence
interval.

## Commands

Run from `packages/ai` (paths below are relative to that package):

```sh
# one-time fixture generation (already committed)
node bench/generate.mjs

# upstream baseline: package install in bench/node
cd bench/node && npm install --no-bin-links --no-audit --no-fund && cd ../..
taskset -c 7 node bench/node/run.mjs > bench/results/node.json \
  2> bench/results/node.stderr.txt

# Blood port
blood bench --samples 31 --json > bench/results/blood.json \
  2> bench/results/blood.stderr.txt
```

`--no-bin-links` is needed because `/sdcard` in this environment refuses the
`.bin` symlinks npm normally creates; module imports still work. The installed
`node_modules` is ignored and is not part of the repository.

## Method

- Inputs are the seven files in `bench/fixtures/`; the same bytes are embedded
  in `bench/fixtures.blood` for Blood. Sizes and hashes are in
  `bench/fixtures/manifest.json`. The fixtures are ASCII JSON, apart from raw
  control bytes in the control workload.
- Node: calibrate iterations to a ~50 ms batch, 5 warmup batches, 31 timed
  batches, release `performance.now()` timing, median and nearest-rank p95.
- Blood: `blood bench --samples 31`; median and p95 come from its JSON report.
  The package is compiled by `blood bench`. Checksums/sinks keep the work alive.
- Throughput is decimal MB/s (1,000,000 bytes/s), computed from p50 and the byte
  count of the input fixture.
- `parse_*` rows benchmark `parse_json_with_repair` against upstream
  `parseJsonWithRepair` (strict parse first, then repair-and-reparse on failure).
- `tool_args_*` rows benchmark `parse_tool_call_arguments` against upstream
  `parseToolCallArguments`. The Blood API takes `Option<str>` by ownership, so
  its loop passes `input.clone()`; Node strings are immutable references and
  pass the same fixture without a copy. This slightly penalizes Blood in these
  rows, most visibly for the 64 KB input.

## Workloads

| Fixture | Bytes | Purpose |
|---|---:|---|
| `small_valid` | 84 | small strict-valid object |
| `small_invalid` | 104 | small object with invalid `\q` and `\url{x}` escapes |
| `typical_valid` | 1916 | ~2 KB strict-valid object with 50 array items |
| `typical_invalid` | 1936 | ~2 KB object with invalid escapes at the end |
| `typical_control` | 1957 | ~2 KB object with raw newline, tab, CR, BS, FF in a string |
| `large_valid` | 67491 | ~64 KB strict-valid object with 1640 items |
| `large_invalid` | 67511 | ~64 KB object with invalid escapes at the end |

## Results

| Workload | Bytes | Blood p50 (ns) | Blood p95 (ns) | Blood MB/s | Node p50 (ns) | Node p95 (ns) | Node MB/s | p50 speedup |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `repair_small_invalid` | 104 | 304.2 | 494.6 | 341.9 | 2689.2 | 4127.1 | 38.7 | 8.84x |
| `repair_typical_invalid` | 1936 | 4989.8 | 9167.7 | 388.0 | 45704.9 | 50897.4 | 42.4 | 9.16x |
| `repair_large_invalid` | 67511 | 172415.9 | 264096.2 | 391.6 | 1556870.8 | 1653474.6 | 43.4 | 9.03x |
| `repair_typical_control` | 1957 | 4939.3 | 7693.4 | 396.2 | 48237.4 | 53411.5 | 40.6 | 9.77x |
| `parse_valid_small` | 84 | 775.8 | 1016.5 | 108.3 | 1826.5 | 1976.0 | 46.0 | 2.35x |
| `parse_valid_typical` | 1916 | 11191.0 | 15700.0 | 171.2 | 30388.9 | 32082.3 | 63.0 | 2.72x |
| `parse_valid_large` | 67491 | 634706.7 | 776942.3 | 106.3 | 1022599.2 | 1069843.1 | 66.0 | 1.61x |
| `parse_typical_invalid` | 1936 | 27532.8 | 34308.9 | 70.3 | 138057.2 | 146206.6 | 14.0 | 5.01x |
| `parse_typical_control` | 1957 | 27620.5 | 37291.8 | 70.9 | 137814.5 | 155047.9 | 14.2 | 4.99x |
| `tool_args_small_invalid` | 104 | 2581.2 | 3725.6 | 40.3 | 16990.0 | 19938.5 | 6.1 | 6.58x |
| `tool_args_valid_small` | 84 | 860.6 | 1565.2 | 97.6 | 1817.7 | 2014.2 | 46.2 | 2.11x |
| `tool_args_valid_typical` | 1916 | 10584.1 | 14519.4 | 181.0 | 29277.0 | 33639.3 | 65.4 | 2.77x |
| `tool_args_valid_large` | 67491 | 618658.6 | 843947.1 | 109.1 | 1030077.7 | 1089815.4 | 65.5 | 1.67x |
| `tool_args_typical_invalid` | 1936 | 26788.5 | 36532.2 | 72.3 | 138050.4 | 209729.8 | 14.0 | 5.15x |
| `tool_args_typical_control` | 1957 | 28459.4 | 37335.6 | 68.8 | 137886.2 | 144301.2 | 14.2 | 4.85x |

Raw outputs: [blood.json](bench/results/blood.json), [node.json](bench/results/node.json),
and the per-run stderr files in `bench/results/`.

## What this comparison does and does not mean

- The Blood and Node functions return the same parsed documents for these
  fixtures, but their value models differ. Blood's `std.json.Value` is a static
  enum with ordered `buf` keys/values and keeps a number's source text; V8
  `JSON.parse` creates dynamic JavaScript objects and IEEE-754 doubles. The
  Node timings therefore include V8 object/string allocation and JIT shape
  behavior, not only a JSON grammar loop. See [MODULE.md](MODULE.md) for the
  value-model and error-text differences.
- The upstream repair is JavaScript string concatenation; Blood's port copies
  runs into a preallocated `str`. Some of the gap in `repair_*` is this data
  building difference as well as AOT compilation.
- All inputs are finished documents. There is no streaming/partial parse in
  this repository yet, and these numbers say nothing about incremental parsing.
- The speedups are large enough that the direction is consistent across several
  runs here, but this is one phone, one architecture, and a benchmark process
  without a performance governor. Treat absolute ns/op as local observations,
  not portable hardware constants.
