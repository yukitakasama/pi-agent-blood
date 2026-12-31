# Module: trace renderer

This package currently ports one upstream module plus the stored-telemetry
data types it imports:

- Upstream source: `packages/telemetry/src/render.ts` from
  [earendil-works/pi](https://github.com/earendil-works/pi),
  `@earendil-works/pi-telemetry` 1.12.0 (snapshot commit
  `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4`).
- Upstream types: the stored-telemetry data types `render.ts` imports from
  `packages/telemetry/src/index.ts` (`AttributeValue`, `SpanAttributes`,
  `SpanStatus`, `StoredSpan`, and the inline event/link shapes).
- Upstream tests: `packages/telemetry/test/render.test.ts`.
- Blood: `src/render.blood`, `src/index.blood`, `src/render_tests.blood`,
  namespace `pi_telemetry`.

Not ported yet: the rest of `index.ts` (context, span, store, metrics,
propagation and typed-schema contracts, `defineTelemetrySchema`,
`createTypedSpanStarter`), `noop.ts`, `metrics.ts`, `memory.ts`, `testing/*`,
and the upstream tests for those modules (`telemetry.test.ts`,
`metrics.test.ts`, `propagation.test.ts`, `store.test.ts`,
`conformance.test.ts`). They are out of scope for this module.

## Upstream mapping

| Upstream | Blood | Notes |
|---|---|---|
| `renderTrace(spans: readonly StoredSpan[]): string` | `pi_telemetry.render_trace(spans: [StoredSpan]) -> str` | pure function; a read-borrow slice instead of a readonly array |
| `StoredSpan` interface | `pi_telemetry.StoredSpan` struct | camelCase fields become snake_case (`trace_id`, `parent_id`, `started_ms`, `ended_ms`) |
| inline `StoredSpan.events` item `{ name, timeMs, attributes }` | `StoredSpanEvent` struct | upstream keeps this shape inline |
| inline `StoredSpan.links` item `{ traceId, spanId, attributes? }` | `StoredSpanLink` struct | optional `attributes` is `Option<Map<...>>` |
| `SpanStatus` (`{status:"ok"} \| {status:"error"; error?: {name; message}}`) | `SpanStatus` enum: `Ok`, `Error(Option<SpanError>)` | `SpanError { name, message }` |
| `SpanAttributes` (`Record<string, AttributeValue \| undefined>`) | `std.Map<str, Option<AttributeValue>>` | no Blood type alias for records; `Option.None` is an explicit `undefined` value |
| `AttributeValue` union | `AttributeValue` enum: `Str(str)`, `Num(f64)`, `Bool(bool)`, `Strs(Vec<str>)`, `Nums(Vec<f64>)`, `Bools(Vec<bool>)` | JavaScript numbers are IEEE-754 doubles |
| `escaped`, `microseconds`, `formatAttributes` (file-local) | private helpers in `render.blood` | not exported, same behavior |
| `JSON.stringify(value)` in `formatAttributes` | `std.json.encode(str)` for strings, ECMAScript number formatting for numbers, literal syntax for arrays/booleans, `null` for non-finite numbers, `undefined` for a missing value | see Behavior parity |
| `Math.round(ms * 1000) / 1000` | private `microseconds(ms)` | floor-based round with half toward +∞, matching `Math.round` |
| `performance`/`Date` | not used by this module | no capabilities or dependencies; `package.blood` has `caps: []`, `deps: []` |

## API

```blood
namespace pi_telemetry

pub fn render_trace(spans: [StoredSpan]) -> str
```

The types in `src/index.blood`:

```blood
pub enum AttributeValue { Str(str), Num(f64), Bool(bool), Strs(Vec<str>), Nums(Vec<f64>), Bools(Vec<bool>) }
pub struct SpanError { pub name: str, pub message: str }
pub enum SpanStatus { Ok, Error(Option<SpanError>) }
pub struct StoredSpanEvent { pub name: str, pub time_ms: f64, pub attributes: std.Map<str, Option<AttributeValue>> }
pub struct StoredSpanLink { pub trace_id: str, pub span_id: str, pub attributes: Option<std.Map<str, Option<AttributeValue>>> }
pub struct StoredSpan {
    pub id: str, pub trace_id: str, pub parent_id: Option<str>, pub name: str,
    pub started_ms: f64, pub ended_ms: f64,
    pub attributes: std.Map<str, Option<AttributeValue>>,
    pub events: Vec<StoredSpanEvent>, pub links: Vec<StoredSpanLink>, pub status: SpanStatus,
}
```

(Shown compactly; the real declarations use one field per line.)

## Behavior parity

### Deduplication and ordering

- Spans are deduplicated by `id` like `new Map(spans.map(s => [s.id, s]))`:
  a later duplicate supplies the content, while the first occurrence keeps
  the map position. Blood builds a `std.Map<str, u64>` (id -> input index) via
  `insert_str_view` and iterates its values in insertion order; the map
  replaces the value on an existing key without moving the key.
- The deduplicated spans are sorted by `started_ms` ascending with Blood's
  stable `Vec.sort_by`. Equal start times keep insertion order.
- The comparator treats a NaN start time as equal to everything, which matches
  `Array.prototype.sort` treating a NaN comparator result as `+0`.
- A span whose `parent_id` is absent or names no deduplicated span is a root.
  As upstream, `parent_id` pointing at an id of the same span makes that span
  a child of itself and therefore it is not a root; it is also unreachable
  from any root, so it never appears in the output at all. This follows from
  the parent lookup and matches the upstream `byId.has(span.parentId)` rule.
- Roots are traversed in start-time order. Children are grouped under their
  parent in the same start-time order and visited depth-first.
- Traversal uses an explicit stack (roots pushed in reverse, children pushed
  in reverse), so deep trees do not recurse.

### Line format

For each visited span, in order:

- indent: two spaces per depth level;
- escaped span name;
- attributes: for each entry in map order, `" " + escaped(key) + "=" + JSON value`;
- `" (" + duration + "ms)"` where duration is
  `microseconds(ended_ms - started_ms)`;
- status: nothing for `Ok`; for `Error(None)` the suffix `" error"`; for
  `Error(Some(e))` the suffix `" error " + escaped(e.name) + ": " + escaped(e.message)`;
- each event on its own line: indent + `"  · "` + escaped name + attributes +
  `" (+" + microseconds(time_ms) + "ms)"`;
- each link on its own line: indent + `"  → link trace "` + escaped trace id +
  `" span "` + escaped span id + attributes when present;
- lines are joined with `"\n"` and there is no trailing newline; empty input
  renders as `""`.

### Escaping

`escaped` writes every C0 control character U+0000..U+001F, DEL U+007F, and
C1 control character U+0080..U+009F as `\uXXXX` with lowercase hex and four
digits. Other characters are copied as their Unicode scalar. It is applied to
span names, event names, attribute keys, link trace/span ids, and error names
and messages. Attribute values are JSON instead: strings use
`std.json.encode` (JSON escaping, e.g. `\n`, `\"`, `\u0001`; DEL and C1 are
not escaped, as in `JSON.stringify`).

### Numbers and durations

- `microseconds(ms)` computes `Math.round(ms * 1000) / 1000` with half values
  rounded toward +∞ (`floor(x)`, plus one when `x - floor(x) >= 0.5`).
  Non-finite values pass through scaled/unscaled.
- Numbers are written with ECMAScript `Number::toString` base-10 layout:
  Blood's `std.text.push_f64_shortest` supplies the shortest round-trip
  digits, which are re-laid out using ECMAScript's fixed/exponential
  thresholds (fixed for `1e-6 <= |x| < 1e21`, `e+21`/`e-7` exponential
  notation otherwise, no trailing `.0`). `-0` renders as `0`; NaN and
  infinities render as `NaN`/`Infinity`/`-Infinity` in durations and as
  `null` as JSON attribute values.
- Known limitation: the shortest-digit step comes from Blood's formatter, not
  V8; the tests cover the threshold and precision cases used by upstream and
  the port, but rare shortest-representation tie cases were not exhaustively
  compared with V8.

## Deliberate divergences from the TypeScript implementation

| Area | Upstream TypeScript | This Blood port | Reason |
|---|---|---|---|
| Data types | structural interfaces and inline anonymous event/link shapes | named structs (`StoredSpanEvent`, `StoredSpanLink`, `SpanError`) and tagged enums (`AttributeValue`, `SpanStatus`) | Blood has no structural or anonymous object types |
| Field naming | camelCase (`traceId`, `startedMs`, `timeMs`, ...) | snake_case (`trace_id`, `started_ms`, `time_ms`, ...) | Blood naming convention |
| Attribute bag | `Record<string, AttributeValue \| undefined>` | `std.Map<str, Option<AttributeValue>>` | Blood has no record type or type alias for it; `Option.None` carries `undefined` so `key=undefined` is preserved |
| Integer-like attribute keys | JavaScript enumerates array-index-like keys first, numerically ascending | `std.Map` keeps insertion order for every key | Blood has no JavaScript object property-order semantics; insertion order is the natural Map behavior |
| Floating-point type | JavaScript double | `f64` | same IEEE-754 double; explicit Blood type |
| Input immutability | `readonly` types plus `Object.freeze` in tests | read-borrow slice `[StoredSpan]`; mutation is rejected statically | Blood ownership replaces runtime freezing; no runtime check is needed |
| Lone UTF-16 surrogates in ids/names/messages | possible in a JavaScript string; `escaped` copies them, `JSON.stringify` escapes them | impossible: Blood `str` holds Unicode scalars only | Blood `str` cannot represent lone surrogates; such data is already replaced when parsed into Blood strings (see `pi_ai` JSON notes) |
| Performance | `Map`/array copies and string concatenation | index-based maps and a preallocated output buffer | equivalent output; avoids cloning `StoredSpan` content |

No public error model exists in this module (`render_trace` is total) and no
Blood capabilities or dependencies are required.

## Tests

`src/render_tests.blood` contains 14 tests. All ten upstream `renderTrace`
cases are ported with the same meaning and expected strings:

1. `renders an unordered trace with attributes, durations, errors, events, and links`
2. `treats missing parents as roots and orders roots and children by start time`
3. `prints cross-trace links without following them, including cycles`
4. `deduplicates spans merged from stores by global ID`
5. `preserves input order for equal start times without mutating the input`
6. `escapes string attribute values without hiding their contents`
7. `renders deep trees without recursive calls` (2000 spans)
8. `renders lengths of time to the microsecond, as the adapters record them`
9. `renders an empty input as an empty string`
10. `escapes control characters in ids, names, attribute keys and error messages`

Added coverage for the port and its edge cases:

11. `deduplicates by id with the last content and the first position` (equal
    start times, so rendered order equals dedup order)
12. `escapes every C0 and C1 control character and DEL` (U+0000..U+00A0 loop)
13. `formats attribute values like JSON.stringify` (number thresholds, `-0`,
    non-finite numbers, strings, arrays, booleans, explicit `undefined`)
14. `rounds durations to the microsecond with ECMAScript Math.round semantics`

Not covered here: the other upstream telemetry test files, because their
modules are not ported yet.

## Commands

Run from the repository (task worktree) root, Blood 0.0.25:

```sh
blood check
blood lint
blood test --engine vm
blood test
blood test --release
```
