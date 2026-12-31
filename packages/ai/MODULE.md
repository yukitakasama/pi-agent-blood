# Modules: `pi_ai`

This package currently ports two upstream files from
[earendil-works/pi](https://github.com/earendil-works/pi),
`@earendil-works/pi-ai` 1.12.0:

- `packages/ai/src/utils/json-parse.ts` (completed tool-call JSON parser;
  streaming parsing pending) -> `src/utils/json_parse.blood`.
- `packages/ai/src/utils/sse.ts` (incremental server-sent-event decoder)
  -> `src/utils/sse.blood`.

The JSON parser was written against commit
`6549fef836a13f6e9e8a073761c809616e5dd19a` and is byte-identical at the
snapshot commit `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4`; the SSE decoder
was taken from that snapshot commit.

## Module: completed tool-call JSON parser

- Upstream: `packages/ai/src/utils/json-parse.ts` from
  `@earendil-works/pi-ai` 1.12.0.
- Blood: `src/utils/json_parse.blood`, namespace `pi_ai`.

`parseStreamingJson`, `StreamingJsonParser`, and the partial-json dependency are
deliberately **not** ported yet. This module handles only finished arguments.

## Upstream mapping

| Upstream | Blood | Notes |
|---|---|---|
| `repairJson(json: string): string` | `pi_ai.repair_json(text: str) -> str` | same string-state machine and escape rules |
| `parseJsonWithRepair<T>(json: string): T` | `pi_ai.parse_json_with_repair(text: str) -> std.json.Value fails { std.json.Bad }` | returns a dynamic JSON value, not a caller-chosen type |
| `parseToolCallArguments(json: string \| undefined)` | `pi_ai.parse_tool_call_arguments(text: Option<str>) -> ToolCallArguments` | field named `error` instead of `argumentsError`; Blood uses `.None` for the absent error |

`ToolCallArguments` in this repository:

```blood
pub struct ToolCallArguments {
    pub arguments: std.json.Value
    pub error: Option<str>
}
```

## Behavior parity

### `repair_json`

- Scans string literals and leaves all text outside double-quoted strings
  byte-for-byte unchanged.
- Escapes raw U+0000..U+001F control characters inside strings:
  `\b`, `\t`, `\n`, `\f`, `\r`, otherwise `\u00xx` with lowercase hex.
  This includes U+0000, which has no special short escape and becomes `\u0000`.
- Preserves valid escapes: `\"`, `\\`, `\/`, `\b`, `\f`, `\n`, `\r`, `\t`,
  and `\u` followed by four hex digits. The hexadecimal digits are copied as
  written, so `\u00E9` stays uppercase.
- Doubles the backslash before any other character, including an unknown letter
  such as `\q`, an invalid/truncated `\u` escape, and a trailing backslash at
  end of input.
- Non-ASCII UTF-8 bytes are copied without re-encoding or control checks.
- The preserved/escaped output is idempotent for the tested cases: repairing a
  repaired string does not change it again.

### `parse_json_with_repair`

1. Calls `std.json.Value.parse(text)`.
2. If that succeeds, returns the value immediately without calling
   `repair_json`.
3. If it fails, computes `repaired = repair_json(text)`.
4. Only if `repaired != text` does it parse `repaired`.
5. If repair made no change, the original `std.json.Bad` is re-raised.

This matches upstream's "strict JSON first, repair only on failure" structure.

### `parse_tool_call_arguments`

- `None`, `""`, and whitespace-only input return the empty JSON object with
  `error: .None`.
- Parses through `parse_json_with_repair`.
- Accepts only `std.json.Value.Object`. Arrays, `null`, strings, numbers, and
  booleans are rejected.
- On any failure (including a parse failure after repair, or a non-object), the
  returned `arguments` is the empty object and `error` is:
  - the parse reason (from `std.text.show(std.json.Bad)`), or the fixed string
    `Tool arguments must be a JSON object`;
  - followed by `"\n\nReceived arguments:\n"` and the original input.
- A cut-off document is never completed and no valid prefix is kept. This is the
  completed-call rule, not streaming recovery.

## Deliberate divergences from the TypeScript implementation

These are consequences of Blood's types and `std.json`, or of this port's
chosen API. They are documented rather than hidden.

| Area | Upstream TypeScript | This Blood port |
|---|---|---|
| Return type | generic/reified JavaScript values | `std.json.Value` |
| Error field name | `argumentsError` (absent on success) | `error: Option<str>` |
| Malformed-JSON error text | V8 `JSON.parse` message | `std.text.show(std.json.Bad)`, e.g. `Bad { at: ..., field: ..., expected: ..., found: ... }` |
| Non-object error text | fixed English sentence, same suffix | identical fixed sentence and suffix |
| Duplicate object keys | JavaScript last-key-wins object | `std.json.Value.Object` keeps every member in order, duplicates included |
| Numbers | IEEE-754 double; `1.0` becomes `1`, large integers lose precision | `std.json.Number` keeps the exact source text (`1.0`, `1e3`, `-0`, ...) |
| Object ordering | JavaScript property enumeration order | insertion order as stored by `std.json.Value.Object` |
| Unpaired UTF-16 surrogate in a string | `JSON.parse` can retain a lone surrogate in a JavaScript string | Blood `str` holds Unicode scalars only; `std.json` replaces an unpaired surrogate escape with U+FFFD |
| Valid surrogate pair | one JavaScript UTF-16 string | one Unicode scalar in `str` (e.g. `\ud83d\ude00` -> 😀) |
| Nesting depth | V8 stack-dependent, far deeper than 128 in typical runs | `std.json.Value.parse` uses `std.json.MAX_DEPTH = 128`; 128 nested arrays parse, 129 returns `std.json.Bad` |
| Streaming/partial input | `parseStreamingJson` returns partial prefixes | out of scope; absent from this package |
| Repair string building | JS concatenation / ropes | preallocated Blood `str` and run copies (performance difference only) |
| Error message source | JavaScript `Error` / runtime | `std.json.Bad` shown with Blood's `Show` |

Examples of the value-model differences:

- `{"a":1,"a":2}` is one object with `a == 2` in JavaScript, but this package's
  `std.json.Value.Object` contains both `a` keys and both values. A future typed
  tool-argument layer must decide whether to reject or normalize duplicates.
- `{"n":1.0}` shows as `{"n":1.0}` in Blood and as `{"n":1}` after
  `JSON.stringify(JSON.parse(...))` in JavaScript.
- `{"s":"\ud83d\ude00"}` decodes to one emoji scalar in both; a lone
  `"\ud800"` becomes U+FFFD in Blood while JavaScript retains a lone surrogate.
- A 129-deep array is rejected by Blood's default `Value.parse`; the upstream
  JavaScript call is limited by the engine stack instead.

Consequences for callers: do not assume a Blood `std.json.Value` is a direct
stand-in for a JavaScript object. In particular, check for duplicate keys and
convert numbers explicitly when building a typed tool-argument validator. The
upstream error-message wording is not reproduced byte-for-byte; the API shape
and the fixed non-object message are.

## Tests

`src/utils/json_parse_tests.blood` contains 19 tests. The five upstream
`parseToolCallArguments` cases are ported as:

1. `parse complete JSON and repair invalid escapes`
2. `empty, missing and whitespace-only arguments`
3. `malformed JSON does not keep its valid prefix`
4. `cut-off JSON is not completed`
5. `non-object JSON is rejected with the upstream message`

Added coverage:

- every raw control character U+0000..U+001F inside a string;
- valid, invalid, and truncated escapes (including `\u`), trailing backslash,
  and doubled backslashes;
- string vs outside-string behavior;
- valid surrogate pairs, lone surrogate replacement, and `std.json`'s 128-depth
  boundary;
- idempotence, valid-JSON identity, non-ASCII/emoji text;
- duplicate keys and exact number text in `std.json.Value`;
- the embedded benchmark fixtures' sizes, repair, and parse behavior.

## Module: server-sent-event decoder

- Upstream: `packages/ai/src/utils/sse.ts` and
  `packages/ai/test/sse.test.ts` from `@earendil-works/pi-ai` 1.12.0,
  snapshot commit `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4`.
- Blood: `src/utils/sse.blood`, `src/utils/sse_tests.blood`,
  namespace `pi_ai`.
- No upstream value imports: the JavaScript `TextDecoder` / `TextEncoder`
  used by the source and tests are replaced with Blood `std.bytes` and
  `std.text` UTF-8 operations.

### Upstream mapping

| Upstream | Blood | Notes |
|---|---|---|
| `ServerSentEvent { event: string \| null; data: string; raw: string[] }` | `pub struct ServerSentEvent { event: Option<str>, data: str, raw: Vec<str> }` | `null` event is `None`; fields are snake_case; `raw` keeps line order |
| `class SseDecoder` | `pub struct SseDecoder` | private decoder state; `SseDecoder.new()` constructs |
| `SseDecoder.push(bytes: Uint8Array)` | `SseDecoder.push(mut decoder: SseDecoder, bytes: [u8]) -> Vec<ServerSentEvent>` | mut-borrow byte slice; returns the events completed by the bytes |
| `SseDecoder.end()` | `SseDecoder.end(mut decoder: SseDecoder) -> Vec<ServerSentEvent>` | flushes the pending line, held CR and final event |
| `new TextDecoder()`, `decode(bytes, { stream: true })`, `decode()` | private `decode_chunk` + `std.text.from_utf8_lossy` | holds one incomplete trailing UTF-8 sequence; strips one leading BOM; malformed sequences become U+FFFD |
| `new TextEncoder().encode(text)` in tests | `std.bytes.of_str(text)` | test-only conversion of fixture text to bytes |
| `event`, `data`, `raw` class fields | fields on the event struct | no public mutable decoder state; mutation through the `mut` receiver |

### Behavior parity

- Lines end with LF, CRLF or CR; a blank line ends an event. A CR at the end of
  a chunk is held so a CRLF split across chunks ends one event, not two.
- Only new text is scanned: an incomplete last line is carried in
  `pending_line` and read once when it ends. Each `push`/`end` costs time linear
  in the bytes it receives; events are emitted as soon as their blank line
  arrives.
- `raw` collects every non-empty line of the current block before comment
  handling, so a comment-only block is dropped with no event and no retained
  raw lines. Lines starting with `:` add no field.
- A line without `:` is a field with the whole line as its name and `""` as its
  value. One leading space after `:` is removed from the value. `event` replaces
  the current event name; `data` appends one line; unknown fields are ignored.
- Blank-line flush joins `data` lines with `"\n"`, returns the event name
  (`None` when no `event` line was seen), and clears `data`, `raw` and the
  event name. As in upstream JavaScript, an empty event name is falsy: an
  `event:` block with no data is dropped, while `event:` with data yields the
  empty string (`Some("")` in the port).
- `end()` decodes the final UTF-8 bytes, processes any pending line, resets the
  held CR, then flushes a final event even when the stream had no blank line.
- The decoder never throws: malformed UTF-8 bytes are replaced with U+FFFD, and
  malformed SSE lines are read leniently as upstream does. It does not parse
  `id`, `retry` or other SSE fields beyond `event` and `data`.
- A leading UTF-8 BOM is removed once at the start of the stream, as the
  default `TextDecoder` does; `end()` resets that state for a later stream.

### Deliberate divergences from the TypeScript implementation

| Area | Upstream TypeScript | This Blood port | Reason |
|---|---|---|---|
| Nullable event name | `string \| null` | `Option<str>`: `None` for `null`, `Some("")` for an empty name | Blood has no nullable union type; `Option` carries both states without losing the empty string |
| Byte input | `Uint8Array` | read-borrow slice `[u8]` | Blood slice type; ownership is static |
| Decoder form | class with private fields and methods | struct with private fields plus `SseDecoder.*` methods taking `mut` | Blood has no classes; mutation is an explicit `mut` borrow |
| Text decoding | `TextDecoder` streaming decode | `std.text.from_utf8_lossy` over complete bytes, with a held incomplete suffix | Blood has no `TextDecoder`; `std.text` provides the same Unicode replacement policy (Table 3-7) and scalar `str` model |
| UTF-16 surrogates | JavaScript strings can hold lone surrogates | impossible: Blood `str` holds Unicode scalars only | `TextDecoder` already produces scalar strings, so decoded SSE text is unaffected |
| Error model | methods throw on nothing in practice | both methods are total (`fails` absent) | the decoder never throws upstream and has no error path here |
| Event identity | new objects per flush | new `ServerSentEvent` values per flush | equivalent observable behavior; Blood has no object identity or freezing semantics |

No Blood capabilities or package dependencies are required (`caps: []`,
`deps: []`).

### Tests

`src/utils/sse_tests.blood` contains ten tests. All four upstream
`SseDecoder` cases are ported with the same meaning and expected values:

1. `gives the same events for every chunking and line ending`
2. `does not end an event at a CRLF split across chunks`
3. `does not carry an empty event name into the next event`
4. `drops comment lines of events without data`

Added coverage for the port and its edge cases:

5. `keeps an empty event field alongside data as an empty string`
6. `ends the stream with its pending line and event`
7. `holds a trailing CR open until the next chunk or end`
8. `decodes UTF-8 split across chunks and strips one leading BOM`
9. `replaces invalid UTF-8 with U+FFFD like TextDecoder`
10. `strips only a leading BOM and resets it for a reused decoder`

Not covered here: the other pi-ai modules (streaming JSON, types, providers),
which are not ported yet.

Commands (run from the repository root or `packages/ai`; targets Blood 0.0.25):

```sh
blood check
blood test --engine vm   # runs without Clang
blood test               # AOT; requires Clang 16+
blood test --release
blood lint
```

The upstream streaming tests are not ported because those functions are not in
this package.
