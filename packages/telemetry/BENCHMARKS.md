# Benchmarks

Trace renderer (`render_trace`): Blood port vs the upstream TypeScript
implementation running on Node. This is a module-level microbenchmark, not a
measurement of a telemetry adapter, a live trace recorder, or the whole Pi
agent.

## Environment and versions

- Device: Windows PC, Intel Core i7-14650HX, 16 cores / 24 logical processors,
  ~32 GiB RAM.
- OS: Windows 11 Home (Chinese), version `10.0.26300`, build `26300`, x64.
- Blood: `blood 0.0.25 (#02fef4fd, store vintage #e480e909)`. Benchmarks ran
  through `blood bench`, which builds and runs the package's `bench_*` functions
  (not `blood test`).
- Node: v26.14.0, V8 `14.6.202.34-node.58`, npm 11.21.3.
- Upstream baseline: `@earendil-works/pi-telemetry` **1.12.0**, pinned in
  `bench/node/package.json` and `bench/node/package-lock.json`; source snapshot
  commit `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4`. The runner imports
  `renderTrace` from `@earendil-works/pi-telemetry/render`.
- Run time: 2027-01-01, around 03:19-03:22 UTC.

Both processes were spawned with PowerShell `Start-Process` and pinned with
`ProcessorAffinity = 4` immediately after spawn (logical CPU 2, affinity mask
`0x4`); the Blood benchmark child inherits the affinity. Affinity is set just
after process creation rather than at creation, and Windows frequency scaling
and boost are not controlled (no governor). A second pinned pair on the same
core reversed the direction only on `render_deep` (see Results); the committed
files are the first matched pair.

## Commands

Run from `packages/telemetry` (paths below are relative to that package):

```sh
# one-time fixture generation (already committed)
node bench/generate.mjs

# upstream baseline: package install in bench/node
cd bench/node && npm install --no-audit --no-fund --no-bin-links && cd ../..
powershell -NoProfile -Command '$p = Start-Process -FilePath node -ArgumentList "bench/node/run.mjs" -PassThru -NoNewWindow -RedirectStandardOutput "bench/results/node.json" -RedirectStandardError "bench/results/node.stderr.txt"; $p.ProcessorAffinity = 4; $p.WaitForExit(); exit $p.ExitCode'

# Blood port
powershell -NoProfile -Command '$p = Start-Process -FilePath blood -ArgumentList "bench","-k","bench_render_","--samples","31","--json" -PassThru -NoNewWindow -RedirectStandardOutput "bench/results/blood.json" -RedirectStandardError "bench/results/blood.stderr.txt"; $p.ProcessorAffinity = 4; $p.WaitForExit(); exit $p.ExitCode'
```

On this machine `blood` was invoked by its full path
(`C:\Users\Yuki\AppData\Local\Programs\Blood\bin\blood.exe`) inside the
PowerShell wrapper; `blood` above assumes the install directory is on `PATH`.
The installed `node_modules` is ignored and is not part of the repository.

## Method

- Inputs are the five JSON fixture files in `bench/fixtures/`; sizes and hashes
  are in `bench/fixtures/manifest.json`. `bench/fixtures.blood` is generated
  from the same JavaScript data and constructs the equivalent `StoredSpan`
  values. Node parses the JSON fixtures once at startup and converts them to
  upstream span objects; Blood constructs its structs once before the timed
  loop. Neither setup step is timed.
- Node: calibrate iterations to a ~50 ms batch, 5 warmup batches, 31 timed
  batches, `performance.now()` timing, median and nearest-rank p95. Each
  iteration calls `renderTrace(spans)` and XORs the output length into a sink.
- Blood: `blood bench --samples 31 --json`; `bench_render_*` calls
  `render_trace(spans)` once per `b.step()` iteration and accumulates the
  output length into its checksum. Median and p95 come from its JSON report.
- Throughput is decimal MB/s (1,000,000 bytes/s) computed from p50 and the byte
  count of the JSON fixture file, not from the rendered output size.
- Speedup is upstream p50 / Blood p50 for the same workload. `render_deep`
  changed direction between the two pinned runs, so its speedup is reported as
  unstable rather than as a single ratio.
- Asymmetry: Node uses JavaScript objects, arrays, `JSON.stringify`,
  `Array.prototype.map` and `Array.prototype.join`; Blood uses structs, enums,
  `std.Map`, and renders into one preallocated `str`. The fixtures avoid
  integer-like attribute keys so Node's property enumeration order matches
  Blood's map insertion order for these inputs. Attribute maps, event/link
  lists and span order are otherwise identical.

## Workloads

| Fixture | Bytes | Spans | Purpose |
|---|---:|---:|---|
| `small` | 4335 | 8 | small unordered forest with all attribute kinds, explicit `undefined`, events, links, errors with/without detail, missing parent |
| `typical` | 65005 | 72 | 4 traces with roots/children/grandchildren, equal start times, control characters, unicode, varied attributes/events/links/errors, shuffled input |
| `large` | 291778 | 400 | 8 traces of 50 spans each with attributes, events, links and errors, shuffled input |
| `duplicates` | 158795 | 300 | 100 ids repeated three times with different content, shuffled, for dedup and stable ordering |
| `deep` | 58891 | 200 | 200-level chain in reverse input order, for iterative traversal and indentation |

## Results

| Workload | Bytes | Blood p50 (ns) | Blood p95 (ns) | Blood MB/s | Node p50 (ns) | Node p95 (ns) | Node MB/s | p50 speedup |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `render_small` | 4335 | 5281.7 | 5715.8 | 820.8 | 34499.2 | 64321.4 | 125.7 | 6.53x |
| `render_typical` | 65005 | 75540.6 | 82954.7 | 860.5 | 250861.2 | 339878.9 | 259.1 | 3.32x |
| `render_large` | 291778 | 421237.5 | 455706.3 | 692.7 | 1087957.0 | 1191122.0 | 268.2 | 2.58x |
| `render_duplicates` | 158795 | 68047.7 | 75132.0 | 2333.6 | 162804.8 | 174357.5 | 975.4 | 2.39x |
| `render_deep` | 58891 | 203275.0 | 227268.8 | 289.7 | 178828.7 | 196895.2 | 329.3 | unstable* |

\* In the committed pair Node's p50 is lower (0.88x). A second pinned pair on
the same core had Blood's p50 lower; the direction changed, so no single
speedup is claimed for `render_deep`.

Raw outputs: [blood.json](bench/results/blood.json),
[node.json](bench/results/node.json), and the per-run stderr files in
`bench/results/`.

## What this comparison does and does not mean

- It measures only `render_trace` on stored spans. It says nothing about span
  recording, storage queries, adapters, metrics, propagation, or the rest of
  the unported telemetry package.
- The value models differ: JavaScript objects/arrays/strings with
  `JSON.stringify` versus Blood structs, enums, ordered maps and preallocated
  strings. The fixtures are equivalent span data, not identical source text;
  the MB/s column normalizes by the JSON fixture size, not by rendered output
  bytes, and rendered output sizes are not part of the table.
- Attribute order matches because the fixtures use non-integer-like keys. A
  JavaScript object would enumerate integer-like keys first; Blood keeps
  insertion order for all keys (documented in [MODULE.md](MODULE.md)).
- `render_duplicates` includes deduplication work and produces fewer rendered
  spans than its input count; its MB/s is still computed from the full fixture
  bytes.
- `render_deep` is near parity and its direction changed across two pinned
  runs; treat it as unstable rather than as a win for either side. The other
  four rows kept the same direction in the repeat pair.
- One machine, one architecture, one core, without a controlled performance
  governor. Absolute ns/op values are local observations, not portable
  constants.
