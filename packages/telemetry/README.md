# `pi_telemetry` — Blood port of `@earendil-works/pi-telemetry`

Blood package `pi_telemetry` in the [pi-agent-blood](../../README.md)
workspace. It is the Blood port of upstream `packages/telemetry`
(`@earendil-works/pi-telemetry`); the pinned upstream source sits at
`upstream/pi/packages/telemetry/`.

> **Experimental partial port — not a complete telemetry package.**
> This package currently contains the trace renderer (`renderTrace`) and the
> stored-telemetry data types it needs. It does not implement
> `TelemetryContext`, `TelemetrySpan`, `TelemetryStore`, metrics, propagation,
> no-op adapters, the in-memory adapter, typed schema helpers, or the adapter
> conformance suite.

The package is pure: no services, capabilities, FFI, network, filesystem
access, or package dependencies.

Implemented:

- `render_trace` — Pi's `renderTrace`: render stored spans as a chronological
  forest with attributes, durations, events, links, and error statuses.
- Stored-telemetry data types from upstream `index.ts`: `StoredSpan`,
  `StoredSpanEvent`, `StoredSpanLink`, `SpanStatus`, `SpanError`,
  `AttributeValue` and the attribute map representation.

Not implemented here: `defineTelemetrySchema`, `createTypedSpanStarter`, the
typed schema inference types, `TelemetryContext`/`TelemetrySpan` contracts,
`TelemetryStore` queries, `TelemetryMetrics`, `TelemetryPropagation`,
`NOOP_TELEMETRY_*`, `InMemoryTelemetryContext`, `telemetryNow`,
`createTypedMetrics`, the conformance suite, and every other Pi package.

Source baseline: [Pi](https://github.com/earendil-works/pi),
`@earendil-works/pi-telemetry` 1.12.0, snapshot commit
`58ac65df2476a35430267a9d0c77fb9f9cb9a5a4`. Status: experimental, targets Blood
v0.0.25. MIT licensed; see [NOTICE](NOTICE) for the adapted upstream files and
[MODULE.md](MODULE.md) for the mapping, parity notes and divergences.

## API

```blood
namespace pi_telemetry

pub fn render_trace(spans: [StoredSpan]) -> str

pub enum AttributeValue { Str(str), Num(f64), Bool(bool), Strs(Vec<str>), Nums(Vec<f64>), Bools(Vec<bool>) }
pub struct SpanError { pub name: str, pub message: str }
pub enum SpanStatus { Ok, Error(Option<SpanError>) }
pub struct StoredSpanEvent { pub name: str, pub time_ms: f64, pub attributes: std.Map<str, Option<AttributeValue>> }
pub struct StoredSpanLink { pub trace_id: str, pub span_id: str, pub attributes: Option<std.Map<str, Option<AttributeValue>>> }
pub struct StoredSpan {
    pub id: str
    pub trace_id: str
    pub parent_id: Option<str>
    pub name: str
    pub started_ms: f64
    pub ended_ms: f64
    pub attributes: std.Map<str, Option<AttributeValue>>
    pub events: Vec<StoredSpanEvent>
    pub links: Vec<StoredSpanLink>
    pub status: SpanStatus
}
```

`render_trace` renders stored spans as a chronological forest, treating absent
or unknown parents as roots. Lengths of time are milliseconds rounded to the
microsecond. Control characters in ids, names, attribute keys and error
messages are escaped as `\uXXXX`; attribute values are formatted as JSON.
Output lines are joined with `"\n"` and an empty input returns `""`.

Example:

```blood
let root = StoredSpan {
    id: "root",
    trace_id: "trace",
    parent_id: .None,
    name: "example.operation",
    started_ms: 0.0,
    ended_ms: 20.0,
    attributes: std.Map.new<str, Option<AttributeValue>>(),
    events: [],
    links: [],
    status: .Ok,
}
let text = pi_telemetry.render_trace([root])
// "example.operation (20ms)"
```

## Behavior notes

- Duplicate span ids are deduplicated like `new Map(...)`: the last span
  supplies the content and the first occurrence keeps its position.
- Spans are ordered by `started_ms`; equal start times preserve input order.
- Traversal is iterative, so deep trees do not recurse.
- `SpanAttributes` is `std.Map<str, Option<AttributeValue>>`; insertion order
  is kept, and `Option.None` represents an explicit `undefined` value
  (rendered `key=undefined`).
- Numbers and durations follow ECMAScript formatting (`2` not `2.0`,
  `1e+21`, `1e-7`, `0` for `-0`).
- Integer-like attribute keys are not reordered ahead of other keys like a
  JavaScript object; all attribute keys keep map insertion order.

All deliberate differences are listed in [MODULE.md](MODULE.md).

## Tests

Run from the repository root:

```sh
blood check
blood lint
blood test --engine vm   # without Clang
blood test               # AOT; requires Clang 16+ (and MSVC/Windows SDK on Windows)
blood test --release
```

Or run the same commands from this package directory. The suite has 14 tests:
the ten upstream `renderTrace` cases plus edge cases for deduplication
content/position, every C0/C1 control character and DEL, JSON attribute value
formatting, and microsecond rounding.

## Benchmarks

`bench/` compares `render_trace` with the pinned upstream package on equivalent
span fixtures. See [BENCHMARKS.md](BENCHMARKS.md) for the environment, commands,
workloads, full p50/p95 table, and caveats. Raw results are in `bench/results/`.
In the recorded pinned pair, Blood's p50 was faster on four of the five
workloads (2.39x to 6.53x); `render_deep` changed direction between repeat runs,
so no single speedup is claimed there. This is a module microbenchmark, not an
adapter-level claim.

## Package layout

- `package.blood` — Blood package manifest (`pi_telemetry` v0.1.0, no caps, no deps).
- `src/index.blood` — stored-telemetry data types from upstream `src/index.ts`.
- `src/render.blood` — `render_trace` (mirrors upstream `src/render.ts`).
- `src/render_tests.blood` — tests.
- `MODULE.md` — upstream mapping, behavior parity and divergences.
- `bench/` — fixture generator, shared fixtures, Blood benchmarks, pinned Node
  baseline, and raw results.
- `BENCHMARKS.md` — performance results and method.
- `NOTICE` — adaptation notice for this package.

## License

MIT. Portions are adapted from Pi, Copyright (c) 2026 Earendil Inc., licensed
under the MIT License. See the repository [LICENSE](../../LICENSE) and
[NOTICE](NOTICE).
