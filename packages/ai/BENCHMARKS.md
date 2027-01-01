# Benchmarks

This file records module-level microbenchmarks for the `pi_ai` package. Each
module section follows the layout in `docs/benchmarking.md`.

## Completed tool-call JSON parser

Completed tool-call argument parsing: Blood port vs the upstream TypeScript
implementation running on Node. This is a module-level microbenchmark, not a
measurement of the whole Pi agent or of a provider/model call.

### Environment and versions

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

### Commands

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

### Method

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

### Workloads

| Fixture | Bytes | Purpose |
|---|---:|---|
| `small_valid` | 84 | small strict-valid object |
| `small_invalid` | 104 | small object with invalid `\q` and `\url{x}` escapes |
| `typical_valid` | 1916 | ~2 KB strict-valid object with 50 array items |
| `typical_invalid` | 1936 | ~2 KB object with invalid escapes at the end |
| `typical_control` | 1957 | ~2 KB object with raw newline, tab, CR, BS, FF in a string |
| `large_valid` | 67491 | ~64 KB strict-valid object with 1640 items |
| `large_invalid` | 67511 | ~64 KB object with invalid escapes at the end |

### Results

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

### What this comparison does and does not mean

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

## Server-sent-event decoder

Incremental server-sent-event decoding (`SseDecoder`): Blood port vs the
upstream TypeScript implementation running on Node. This is a module-level
microbenchmark, not a measurement of provider streams, the agent loop, or the
rest of Pi.

### Environment and versions

- Device: Windows PC, Intel Core i7-14650HX, 16 cores / 24 logical processors,
  ~32 GiB RAM.
- OS: Windows 11 Home (Chinese), version `10.0.26300`, build `26300`, x64.
- Blood: `blood 0.0.25 (#02fef4fd, store vintage #e480e909)`. Benchmarks ran
  through `blood bench`, which builds and runs the package's `bench_*` functions
  (not `blood test`).
- Node: v26.14.0, V8 `14.6.202.34-node.58`, npm 11.21.3.
- Upstream baseline: `@earendil-works/pi-ai` **1.12.0**, pinned in
  `bench/sse/node/package.json` and `bench/sse/node/package-lock.json`; source
  snapshot commit `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4`. The runner
  imports `SseDecoder` from `@earendil-works/pi-ai/utils/sse`.
- Run time: 2027-01-01, around 03:20-03:24 UTC.

Both processes were spawned with PowerShell `Start-Process` and pinned with
`ProcessorAffinity = 4` immediately after spawn (logical CPU 2, affinity mask
`0x4`); the Blood benchmark child inherits the affinity. Affinity is set just
after process creation rather than at creation, and Windows frequency scaling
and boost are not controlled (no governor). A second pinned pair on the same
core kept the same direction on every row; the committed files are the first
matched pair.

### Commands

Run from `packages/ai` (paths below are relative to that package):

```sh
# one-time fixture generation (already committed)
node bench/sse/generate.mjs

# upstream baseline: package install in bench/sse/node
cd bench/sse/node && npm install --no-audit --no-fund --no-bin-links && cd ../../..
powershell -NoProfile -Command '$p = Start-Process -FilePath node -ArgumentList "bench/sse/node/run.mjs" -PassThru -NoNewWindow -RedirectStandardOutput "bench/sse/results/node.json" -RedirectStandardError "bench/sse/results/node.stderr.txt"; $p.ProcessorAffinity = 4; $p.WaitForExit(); exit $p.ExitCode'

# Blood port (only the SSE workloads; the JSON parser results stay in bench/results/)
powershell -NoProfile -Command '$p = Start-Process -FilePath blood -ArgumentList "bench","-k","bench_sse_","--samples","31","--json" -PassThru -NoNewWindow -RedirectStandardOutput "bench/sse/results/blood.json" -RedirectStandardError "bench/sse/results/blood.stderr.txt"; $p.ProcessorAffinity = 4; $p.WaitForExit(); exit $p.ExitCode'
```

On this machine `blood` was invoked by its full path
(`C:\Users\Yuki\AppData\Local\Programs\Blood\bin\blood.exe`) inside the
PowerShell wrapper; `blood` above assumes the install directory is on `PATH`.
The installed `node_modules` is ignored and is not part of the repository.

### Method

- Inputs are the six `.sse` files in `bench/sse/fixtures/`; sizes and SHA-256
  hashes are in `bench/sse/fixtures/manifest.json`. The same bytes are embedded
  as string literals in `bench/sse/fixtures.blood`. Both sides encode the
  fixture to bytes once before timing (`std.bytes.of_str` / `TextEncoder`) and
  precompute chunk ranges or views once; neither setup step is timed.
- Node: calibrate iterations to a ~50 ms batch, 5 warmup batches, 31 timed
  batches, `performance.now()` timing, median and nearest-rank p95. Each
  iteration creates a new `SseDecoder`, pushes every chunk, calls `end()`, and
  XORs event `data`, `raw` and event-name lengths into a sink.
- Blood: `blood bench -k bench_sse_ --samples 31 --json`; each `bench_sse_*`
  function creates a new `SseDecoder` per `b.step()` iteration, pushes each
  chunk, calls `end()`, and adds the same event lengths into its checksum.
  Median and p95 come from its JSON report.
- Throughput is decimal MB/s (1,000,000 bytes/s) computed from p50 and the
  byte count of the input fixture.
- Speedup is upstream p50 / Blood p50 for the same workload. Chunk size is
  part of the workload: `0` in the Node raw file means one whole-fixture push.
- Asymmetry: Node precomputes `Uint8Array` subarray views for chunked
  workloads; Blood precomputes `(start, end)` ranges and takes a `[u8]` slice
  view per push. Both pay one decoder allocation per iteration. Blood decodes
  UTF-8 through `std.bytes.Bytes` / `std.text.from_utf8_lossy` into `str`
  values; upstream uses native `TextDecoder` and JavaScript strings. The
  checksum arithmetic differs (Node XOR, Blood wrapping addition), but both
  consume every returned event's lengths so the work cannot be optimized away.

### Workloads

| Fixture | Bytes | Purpose |
|---|---:|---|
| `small_single` | 34 | one small event in one push |
| `typical_stream` | 1334 | 18 events with comments, event names, `id`/`retry` fields, multi-line and empty `data` lines, unicode, and mixed LF/CRLF/CR; run as one chunk and as 7-byte chunks |
| `large_stream` | 64007 | many events, mostly LF with periodic CRLF, one chunk |
| `large_event` | 64066 | one large event with many data lines, 1024-byte chunks |
| `unicode_bom` | 1433 | leading BOM plus 20 events with multibyte text and mixed CRLF/LF, 5-byte chunks that split UTF-8 sequences |
| `crlf_boundary` | 69 | mixed line endings and multibyte text, 1-byte chunks |

### Results

| Workload | Bytes | Blood p50 (ns) | Blood p95 (ns) | Blood MB/s | Node p50 (ns) | Node p95 (ns) | Node MB/s | p50 speedup |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `sse_single_small` | 34 | 548.3 | 558.6 | 62.0 | 1925.4 | 4900.2 | 17.7 | 3.51x |
| `sse_typical_one_chunk` | 1334 | 11711.1 | 11967.6 | 113.9 | 23240.3 | 35478.1 | 57.4 | 1.98x |
| `sse_typical_chunked_7` | 1334 | 25182.0 | 25844.9 | 53.0 | 117499.3 | 134190.7 | 11.4 | 4.67x |
| `sse_large_stream_one_chunk` | 64007 | 915212.5 | 1081912.5 | 69.9 | 559343.0 | 652819.0 | 114.4 | 0.61x |
| `sse_large_event_chunked_1024` | 64066 | 631512.5 | 728837.5 | 101.4 | 458382.0 | 485002.0 | 139.8 | 0.73x |
| `sse_unicode_chunked_5` | 1433 | 31544.1 | 32158.2 | 45.4 | 220516.7 | 260627.3 | 6.5 | 6.99x |
| `sse_crlf_boundary_1byte` | 69 | 4847.2 | 5155.9 | 14.2 | 23864.6 | 29452.7 | 2.9 | 4.92x |

Raw outputs: [blood.json](bench/sse/results/blood.json),
[node.json](bench/sse/results/node.json), and the per-run stderr files in
`bench/sse/results/`.

### What this comparison does and does not mean

- It measures only `SseDecoder.push`/`end` on finished byte fixtures. It says
  nothing about HTTP transport, provider parsing, backpressure, or the rest of
  the unported pi-ai package.
- Blood is faster on the small and chunked rows (1.98x to 6.99x), but Node is
  faster on both ~64 KB rows: `sse_large_stream_one_chunk` (0.61x) and
  `sse_large_event_chunked_1024` (0.73x). The benchmark does not profile why;
  the Blood port copies incoming bytes into `pending_bytes` and decodes through
  `from_utf8_lossy`, while upstream uses native `TextDecoder`. Treat this as an
  observed tradeoff, not a general claim that one runtime is faster.
- The value models differ: upstream returns `string | null` and `string[]`
  over UTF-16 strings; Blood returns `Option<str>`, `str` and `Vec<str>` over
  Unicode scalars. The benchmark checks only lengths, not value equality; the
  ported tests cover behavior parity. All fixtures are valid UTF-8, so the
  malformed-UTF-8 replacement path is not measured.
- MB/s normalizes by input fixture bytes, not by decoded event or string bytes.
- One machine, one architecture, one core, without a controlled performance
  governor. Absolute ns/op values are local observations, not portable
  constants. The repeat pair kept the same direction on every row.
