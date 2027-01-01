# `pi_ai` — Blood port of `@earendil-works/pi-ai`

Blood package `pi_ai` in the [pi-agent-blood](../../README.md) workspace. It is
the Blood port of upstream `packages/ai` (`@earendil-works/pi-ai`); the pinned
upstream source sits at `upstream/pi/packages/ai/`.

> **Experimental partial port — not a complete Pi package and not a Pi agent.**
> This package currently contains three small modules: the completed tool-call
> JSON argument parser, the incremental streaming JSON parser, and the
> incremental server-sent-event decoder from Pi AI. It does not implement
> `parseStreamingJson`/partial JSON recovery, providers, an agent loop, tools,
> sessions, or the `pi` application.

The package is pure: no services, capabilities, FFI, network, filesystem
access, or package dependencies.

Implemented:

- `repair_json` — Pi's `repairJson`: escape raw control characters inside JSON
  strings and double backslashes before invalid/truncated escapes.
- `parse_json_with_repair` — Pi's `parseJsonWithRepair` logic, returning
  `std.json.Value`.
- `parse_tool_call_arguments` — Pi's completed-call parser: parse an optional
  JSON argument string, accept only a JSON object, and return either the object
  or an error string that includes the received text.
- `StreamingJsonParser` — Pi's incremental tolerant JSON parser: `append(text)`
  returns the `JsonChange` values it made and `snapshot()` returns the partial
  value read so far (a view of the cached snapshot).
- `ToolCallArgumentsStream` — Pi's streaming tool-call arguments: `append` and
  `replace` return the partial arguments as an object (or `{}`), `finish` runs
  one full `parse_tool_call_arguments` parse, and `text` returns the raw text.
- `JsonValue`, `JsonPathSegment`, `JsonChange`, `StreamReplace` — the streaming
  parser's value, path, change, and replace-result types.
- `SseDecoder` — Pi's incremental server-sent-event decoder: `push(bytes)` and
  `end()` decode LF, CRLF or CR-terminated lines from a UTF-8 byte stream and
  return completed `ServerSentEvent` values.
- `ServerSentEvent` — one decoded event with an optional `event` name, `data`
  lines joined by `"\n"`, and the raw lines for diagnostics.

Not implemented here: `parseStreamingJson` and its external partial-json
dependency, message/tool types (`src/types.ts`), `transformMessages`, provider
clients, streaming event reduction (the SSE decoder is only the line/event
decoder), the agent loop, sessions, compaction, or anything UI related. The
frontend experiment lives in a separate repository,
`yukitakasama/pi-tui-blood`.

Source baseline: [Pi](https://github.com/earendil-works/pi),
`@earendil-works/pi-ai` 1.12.0. The JSON parser was ported from commit
`6549fef836a13f6e9e8a073761c809616e5dd19a`; the snapshot in `upstream/pi/` is
at commit `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4`, where
`packages/ai/src/utils/json-parse.ts` is unchanged and
`src/utils/streaming-json.ts` and `src/utils/sse.ts` were taken from. Status:
experimental, targets Blood v0.0.25. MIT licensed; see
[NOTICE](NOTICE) for the adapted upstream files and [MODULE.md](MODULE.md) for
behavioral divergences.

## API

```blood
namespace pi_ai

pub fn repair_json(text: str) -> str

pub fn parse_json_with_repair(text: str) -> std.json.Value fails { std.json.Bad }

pub struct ToolCallArguments {
    pub arguments: std.json.Value
    pub error: Option<str>
}

pub fn parse_tool_call_arguments(text: Option<str>) -> ToolCallArguments

pub enum JsonValue {
    Null
    Bool(bool)
    Num(f64)
    Str(str)
    Array(Vec<JsonValue>)
    Object(std.Map<str, JsonValue>)
}

pub enum JsonPathSegment {
    Key(str)
    Index(u64)
}

pub enum JsonChange {
    Set { path: Vec<JsonPathSegment>, value: JsonValue }
    Append { path: Vec<JsonPathSegment>, text: str }
}

pub struct StreamReplace {
    pub delta: Option<str>
    pub arguments: JsonValue
}

pub struct StreamingJsonParser { ... }

pub fn StreamingJsonParser.new() -> StreamingJsonParser
pub fn StreamingJsonParser.append(mut p: StreamingJsonParser, text: str) -> Vec<JsonChange>
pub fn StreamingJsonParser.snapshot(mut p: StreamingJsonParser) -> Option<view JsonValue>

pub struct ToolCallArgumentsStream { ... }

pub fn ToolCallArgumentsStream.new() -> ToolCallArgumentsStream
pub fn ToolCallArgumentsStream.append(mut stream: ToolCallArgumentsStream, delta: str) -> view JsonValue
pub fn ToolCallArgumentsStream.replace(mut stream: ToolCallArgumentsStream, text: str) -> StreamReplace
pub fn ToolCallArgumentsStream.finish(stream: ToolCallArgumentsStream) -> ToolCallArguments
pub fn ToolCallArgumentsStream.text(stream: ToolCallArgumentsStream) -> view str

pub struct ServerSentEvent {
    pub event: Option<str>
    pub data: str
    pub raw: Vec<str>
}

pub struct SseDecoder { ... }

pub fn SseDecoder.new() -> SseDecoder
pub fn SseDecoder.push(mut decoder: SseDecoder, bytes: [u8]) -> Vec<ServerSentEvent>
pub fn SseDecoder.end(mut decoder: SseDecoder) -> Vec<ServerSentEvent>
```

`parse_tool_call_arguments` always returns a JSON object in `arguments`: on
failure it is the empty object and `error` is present. A missing option,
empty text, and whitespace-only text return the empty object with no error. No
prefix of a cut-off document is retained.

Example host usage:

```blood
let result = pi_ai.parse_tool_call_arguments(.Some(arguments_text))
match result.error {
    .None => {
        // result.arguments is a std.json.Value.Object; validate its fields.
    },
    .Some(message) => {
        // message ends with "\n\nReceived arguments:\n" plus the original text.
    },
}
```

`repair_json` only edits inside double-quoted JSON strings. Text outside strings
is copied unchanged. On a valid JSON document it normally returns the input
unchanged; use `parse_json_with_repair` for the strict-first parse behavior.

## Behavior notes

- `parse_json_with_repair` first parses strictly. Only if that fails **and**
  `repair_json` changed the text does it parse the repaired text. If repair did
  not change the input, the original `std.json.Bad` is returned.
- `parse_tool_call_arguments` rejects arrays, `null`, numbers, strings, and
  booleans with the fixed message `Tool arguments must be a JSON object\n\nReceived arguments:\n`
  followed by the input.
- The error text for malformed JSON uses Blood's `std.json.Bad` description, not
  V8's `JSON.parse` wording. The fixed non-object message is identical to
  upstream.
- Blood uses `std.json.Value` rather than TypeScript values. Object members keep
  insertion order and duplicate keys; numbers keep their exact source text;
  unpaired surrogates are replaced with U+FFFD; `std.json` rejects more than 128
  nested containers. These and the remaining differences are documented in
  [MODULE.md](MODULE.md).
- `StreamingJsonParser.append` scans only the new piece and never throws:
  unterminated strings and containers show what was read so far, incomplete
  escapes are held back, missing commas/colons are tolerated, invalid values and
  text after the root are dropped, and unknown escapes/words are handled like
  Pi's `repairJson`/`parseStreamingJson`. `snapshot()` returns a view of the
  cached snapshot (valid until the next `append`); use `.to_owned()` to keep it.
  Blood has no shared copy-on-write values, so snapshot credit charges the full
  deep copy of open frames and pending strings; this can make a preview lag
  behind a large open container or string while keeping total copying linear.
  Changes report `Set`/`Append` events in order, with a container deeper than
  32 levels reported whole once it closes.
- `ToolCallArgumentsStream` returns `{}` until the partial root is an object,
  keeps the raw text, and applies a private full-preview change stream directly
  to its cached arguments instead of taking snapshots per delta. That stream
  includes pending scalars (invalid or over-64-byte tokens are withdrawn to
  the committed value) and has no 32-level path cap, so its immediate previews
  match `snapshot()`'s shape while the public `JsonChange` list keeps its
  pending-scalar omission and depth cap. `replace` returns
  `Some(missing)`/`Some("")` for a continuation or `None` when it restarts.
  `finish` delegates to `parse_tool_call_arguments`, cloning the raw text once
  for that existing by-value API, so final malformed-argument errors use the
  completed-call parser's rules. Partial arguments use `JsonValue`; `finish`
  returns `ToolCallArguments` with `std.json.Value`.
- Blood `str` values hold Unicode scalars, so a lone escaped high surrogate is
  held while the string is open and becomes U+FFFD at the string end or before
  the next scalar (upstream JavaScript retains lone UTF-16 surrogates). Object
  members are `std.Map<str, JsonValue>` with no prototypes; duplicate keys keep
  their first position and `__proto__` is an ordinary key. Numbers are
  `JsonValue.Num(f64)` and can be non-finite for huge exponents, as with
  JavaScript numbers. These and other differences are in [MODULE.md](MODULE.md).
- `SseDecoder` scans only the new bytes on each `push`, holds a trailing CR until
  the next chunk so a CRLF split across chunks is one line ending, holds an
  incomplete UTF-8 sequence until it completes, strips one leading UTF-8 BOM,
  and flushes a pending line and event in `end()`. Comment lines add no event;
  an empty `event:` name with data is `Some("")`, while an empty block is
  dropped. Invalid UTF-8 becomes U+FFFD. See [MODULE.md](MODULE.md) for the
  mapping and divergences.

## Tests

Run from the repository root:

```sh
blood check
blood test --engine vm   # without Clang
blood test               # AOT; requires Clang 16+ (and MSVC/Windows SDK on Windows)
blood test --release
blood lint
```

Or run the same commands from this package directory (`packages/ai`). The port
targets Blood v0.0.25; locally verified with Blood 0.0.25 (`blood check` ok, `blood lint` 0 findings,
`blood test` and `blood test --release` each 71/71 workspace tests: 57 in `pi_ai`
and 14 in `pi_telemetry`; `pi_ai` has 19 JSON parser tests, 28 streaming JSON
tests, and 10 SSE tests; `blood test --engine vm` passed 71/71 with the
pre-existing telemetry deep-tree case given a 60-second local timeout).

The JSON parser suite ports upstream's five `parseToolCallArguments` cases and
adds cases for all 32 raw control characters, valid/invalid/truncated escapes,
text inside and outside strings, Unicode and surrogate pairs, idempotence,
valid-JSON identity, empty/missing input, non-object rejection, truncated
input, the `std.json` depth limit, and embedded benchmark fixtures.

The streaming JSON suite ports 26 of upstream's 31 test cases (including the
74 partial-json and fixJson vectors and the 316-document JSONTestSuite fixture;
the 500-nested-array document is checked in its own test), adapting the deep
nesting test to depth 200 and adding VM-compatible `@budget` regressions for
streamed tool arguments, open-string snapshots, and open containers holding
completed strings. Five upstream cases are not ported: the comparison with the
unported `parseStreamingJson`, three Node `allocatedBytes` cost tests, and the
`WeakRef`/GC collection test; see [MODULE.md](MODULE.md) for the exact list,
reduced fuzz counts, and the `std.json` oracle adaptation.

The SSE suite ports all four upstream `SseDecoder` cases (every chunking and
line ending, CRLF split across chunks, an empty event name not carrying over,
comment-only blocks dropped) and adds cases for an empty event name alongside
data, pending line/event flushing in `end()`, a trailing CR followed by a
non-LF chunk, UTF-8 split across chunks with a leading BOM, malformed UTF-8
(overlong, surrogate, out-of-range and truncated sequences) split across
chunks, and BOM preservation/reuse after `end()`.

## Benchmarks

`bench/` holds the JSON parser harness and `bench/sse/` holds the SSE decoder
harness; both compare the port with the pinned upstream package on identical
fixtures. See [BENCHMARKS.md](BENCHMARKS.md) for the environment, commands,
workloads, full p50/p95 tables, and caveats. Raw results are in
`bench/results/` and `bench/sse/results/`. In the recorded pinned runs, the
JSON parser was faster on every measured row (1.61x to 9.77x); the SSE decoder
was faster on the small and chunked rows (1.98x to 6.99x) and slower than Node
on the two ~64 KB single-chunk rows (0.61x and 0.73x). These are module
microbenchmarks, not agent-level claims.

## Package layout

- `package.blood` — Blood package manifest (`pi_ai` v0.1.0, no caps, no deps).
- `src/utils/json_parse.blood` — the JSON parser module (mirrors upstream
  `src/utils/json-parse.ts`).
- `src/utils/json_parse_tests.blood` — JSON parser tests.
- `src/utils/streaming_json.blood` — the incremental streaming JSON parser
  module (mirrors upstream `src/utils/streaming-json.ts`).
- `src/utils/streaming_json_tests.blood` — streaming JSON parser tests,
  vectors, and the embedded JSONTestSuite fixture.
- `src/utils/sse.blood` — the SSE decoder module (mirrors upstream
  `src/utils/sse.ts`).
- `src/utils/sse_tests.blood` — SSE decoder tests.
- `bench/` — JSON parser fixture generator, shared fixtures, Blood benchmarks,
  pinned Node baseline, and raw results.
- `bench/sse/` — SSE decoder fixture generator, shared fixtures, Blood
  benchmarks, pinned Node baseline, and raw results.
- `MODULE.md` — upstream mapping and behavioral divergences.
- `BENCHMARKS.md` — performance results and method for both modules.
- `NOTICE` — adaptation notice for this package.

## License

MIT. Portions are adapted from Pi, Copyright (c) 2026 Earendil Inc., licensed
under the MIT License. See the repository [LICENSE](../../LICENSE),
[NOTICE](NOTICE), and [BENCHMARKS.md](BENCHMARKS.md).
