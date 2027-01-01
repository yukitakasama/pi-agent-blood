# `pi_ai` — Blood port of `@earendil-works/pi-ai`

Blood package `pi_ai` in the [pi-agent-blood](../../README.md) workspace. It is
the Blood port of upstream `packages/ai` (`@earendil-works/pi-ai`); the pinned
upstream source sits at `upstream/pi/packages/ai/`.

> **Experimental partial port — not a complete Pi package and not a Pi agent.**
> This package currently contains two small modules: the completed tool-call
> JSON argument parser and the incremental server-sent-event decoder from Pi
> AI. It does not implement streaming JSON parsing, providers, an agent loop,
> tools, sessions, or the `pi` application.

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
- `SseDecoder` — Pi's incremental server-sent-event decoder: `push(bytes)` and
  `end()` decode LF, CRLF or CR-terminated lines from a UTF-8 byte stream and
  return completed `ServerSentEvent` values.
- `ServerSentEvent` — one decoded event with an optional `event` name, `data`
  lines joined by `"\n"`, and the raw lines for diagnostics.

Not implemented here: `parseStreamingJson`, `StreamingJsonParser`, partial-JSON
recovery, message/tool types, `transformMessages`, provider clients, streaming
event reduction (the SSE decoder is only the line/event decoder), the agent
loop, sessions, compaction, or anything UI related. The frontend experiment
lives in a separate repository, `yukitakasama/pi-tui-blood`.

Source baseline: [Pi](https://github.com/earendil-works/pi),
`@earendil-works/pi-ai` 1.12.0. The JSON parser was ported from commit
`6549fef836a13f6e9e8a073761c809616e5dd19a`; the snapshot in `upstream/pi/` is
at commit `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4`, where
`packages/ai/src/utils/json-parse.ts` is unchanged and `src/utils/sse.ts` was
taken from. Status: experimental, targets Blood v0.0.25. MIT licensed; see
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
targets Blood v0.0.25; locally verified with Blood 0.0.25 (`blood check` ok,
`blood test --engine vm`: 29 passed: 19 for the JSON parser and 10 for the SSE
decoder).

The JSON parser suite ports upstream's five `parseToolCallArguments` cases and
adds cases for all 32 raw control characters, valid/invalid/truncated escapes,
text inside and outside strings, Unicode and surrogate pairs, idempotence,
valid-JSON identity, empty/missing input, non-object rejection, truncated
input, the `std.json` depth limit, and embedded benchmark fixtures.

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
