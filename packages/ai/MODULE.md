# Modules: `pi_ai`

This package currently ports three upstream files from
[earendil-works/pi](https://github.com/earendil-works/pi),
`@earendil-works/pi-ai` 1.12.0:

- `packages/ai/src/utils/json-parse.ts` (completed tool-call JSON parser;
  `parseStreamingJson` and its partial-json dependency pending)
  -> `src/utils/json_parse.blood`.
- `packages/ai/src/utils/streaming-json.ts` (incremental
  `StreamingJsonParser` and `ToolCallArgumentsStream`)
  -> `src/utils/streaming_json.blood`.
- `packages/ai/src/utils/sse.ts` (incremental server-sent-event decoder)
  -> `src/utils/sse.blood`.

The JSON parser was written against commit
`6549fef836a13f6e9e8a073761c809616e5dd19a` and is byte-identical at the
snapshot commit `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4`; the streaming JSON
parser (with its tests and JSONTestSuite fixture) and the SSE decoder were
taken from that snapshot commit.

## Module: completed tool-call JSON parser

- Upstream: `packages/ai/src/utils/json-parse.ts` from
  `@earendil-works/pi-ai` 1.12.0.
- Blood: `src/utils/json_parse.blood`, namespace `pi_ai`.

`parseStreamingJson` and its partial-json dependency are deliberately **not**
ported yet. This module handles only finished arguments; the incremental
`StreamingJsonParser` lives in `src/utils/streaming_json.blood` below.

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

## Module: incremental streaming JSON parser

- Upstream: `packages/ai/src/utils/streaming-json.ts`,
  `packages/ai/test/streaming-json.test.ts`, and
  `packages/ai/test/data/json-test-suite.json` from
  `@earendil-works/pi-ai` 1.12.0, snapshot commit
  `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4`.
- Blood: `src/utils/streaming_json.blood`,
  `src/utils/streaming_json_tests.blood`, namespace `pi_ai`.
- Dependencies: uses `pi_ai.parse_tool_call_arguments` from
  `src/utils/json_parse.blood` (already ported); no capabilities or workspace
  dependencies (`caps: []`, `deps: []`). `JsonValue` is defined in this module
  rather than in the unported `types.ts`; `parseStreamingJson` and its external
  partial-json dependency are out of scope.

### Upstream mapping

| Upstream | Blood | Notes |
|---|---|---|
| `JsonValue` (`types.ts`) | `pub enum JsonValue { Null, Bool(bool), Num(f64), Str(str), Array(Vec<JsonValue>), Object(std.Map<str, JsonValue>) }` | local value type; `undefined`/absent snapshot is `Option.None`, JSON `null` is `.Null` |
| `JsonPath = readonly (string \| number)[]` | `Vec<JsonPathSegment>` with `pub enum JsonPathSegment { Key(str), Index(u64) }` | Blood has no type alias or untagged union; array indices are `u64` |
| `JsonChange = { kind: "set"; path; value } \| { kind: "append"; path; text }` | `pub enum JsonChange { Set { path: Vec<JsonPathSegment>, value: JsonValue }, Append { path: Vec<JsonPathSegment>, text: str } }` | same ordering and timing of reports |
| `class StreamingJsonParser` | `pub struct StreamingJsonParser` | private state; constructed with `StreamingJsonParser.new()` |
| `StreamingJsonParser.append(text)` | `pi_ai.StreamingJsonParser.append(mut p: StreamingJsonParser, text: str) -> Vec<JsonChange>` | reads each piece once; returns the changes it made in order |
| `StreamingJsonParser.snapshot()` | `pi_ai.StreamingJsonParser.snapshot(mut p: StreamingJsonParser) -> Option<view JsonValue>` | `None` before a value starts; returned view borrows the cached snapshot until the next `append()`; use `.to_owned()` to keep an independent value |
| `class ToolCallArgumentsStream` | `pub struct ToolCallArgumentsStream` | private text, parser, and cached partial arguments |
| `ToolCallArgumentsStream.append(delta)` | `pi_ai.ToolCallArgumentsStream.append(mut stream: ToolCallArgumentsStream, delta: str) -> view JsonValue` | partial arguments are the snapshot when it is an object, otherwise `{}`; view stays valid until the next mutating call |
| `ToolCallArgumentsStream.replace(text)` | `pi_ai.ToolCallArgumentsStream.replace(mut stream: ToolCallArgumentsStream, text: str) -> StreamReplace` | `StreamReplace { delta: Option<str>, arguments: JsonValue }`: `Some("")` when the text is unchanged, `Some(missing)` when it extends the stream, `None` when it restarts |
| `ToolCallArgumentsStream.finish()` | `pi_ai.ToolCallArgumentsStream.finish(stream: ToolCallArgumentsStream) -> ToolCallArguments` | delegates to `parse_tool_call_arguments(.Some(text))`; returns `arguments: std.json.Value` and `error: Option<str>` |
| `ToolCallArgumentsStream.text` getter | `pi_ai.ToolCallArgumentsStream.text(stream: ToolCallArgumentsStream) -> view str` | raw text received so far |
| `parseToolCallArguments` (import) | `pi_ai.parse_tool_call_arguments(text: Option<str>) -> ToolCallArguments` | existing module in `src/utils/json_parse.blood` |
| `ToolCall["arguments"]` | `JsonValue` for partial arguments; `std.json.Value` in `finish()`'s `ToolCallArguments` | the existing completed-call parser keeps its `std.json.Value` API |

### Behavior parity

- `append` reads each piece once with the same chunk-independent state machine
  as upstream: unterminated strings show characters read so far, incomplete
  escapes are held back until complete, unterminated containers show the
  members/elements read so far, a member whose key or value has not started is
  omitted, literal prefixes (`true`, `false`, `null`) and valid unterminated
  numbers show, and an exponent without digits is ignored.
- Malformed text is read leniently as upstream: raw control characters inside
  strings stay visible, invalid escapes such as `\d` and malformed `\u` escapes
  stay literal, missing commas and colons are tolerated, values in invalid
  positions and unknown words are dropped, and text after the root value is
  ignored. Neither `append` nor `snapshot` throws.
- Snapshots are copies of the open containers (innermost first) over the
  completed value, as upstream; a snapshot copied with `.to_owned()` never
  changes after later appends.
- Changes match upstream: a new key, member, array item or finished value
  reports `Set` (strings first reported with their first text and empty
  containers when opened); extending an open string reports `Append`; a value
  that ends and a string that starts in the same piece report in that order;
  incomplete number/literal scalars are omitted from changes; a container
  nested deeper than 32 levels is reported once as its whole value when it
  closes; values in invalid positions and text after the root report nothing.
- Copy credit and preview lag follow upstream: `append` adds
  `CREDIT_PER_APPEND = 256` plus `CREDIT_PER_CHARACTER = 8` per byte;
  `snapshot` spends the open-path copy cost and returns the previous snapshot
  while the cost exceeds the credit. Pending scalars longer than 64 bytes are
  not shown by `snapshot`, matching upstream.
- `ToolCallArgumentsStream`: `append` returns `{}` until the partial root is an
  object; unchanged text returns the same partial arguments; `replace` reports
  the missing suffix for a continuing text and restarts with `delta: None`
  otherwise; `finish` performs one full `parse_tool_call_arguments` call so
  malformed arguments are reported with the existing completed-call behavior.
- JSON values keep insertion order and update duplicate keys in their first
  position; `__proto__` is an ordinary key with no prototype effects. Number
  tokens use the same JSON number grammar and `std.num.parse_f64`; huge
  exponents overflow to ±Infinity and tiny exponents underflow to zero as with
  JavaScript `Number`.

### Deliberate divergences from the TypeScript implementation

| Area | Upstream TypeScript | This Blood port | Reason |
|---|---|---|---|
| Value representation | dynamic JS values (`JsonValue` from `types.ts`); objects are JS objects with prototypes and property enumeration rules | `JsonValue` enum with `Vec` arrays and `std.Map<str, JsonValue>` objects; no prototypes or `undefined` | Blood has no JavaScript value model and `types.ts` is not ported; `std.Map` is the natural object type |
| Object keys | own properties, with integer-like key enumeration order and `__proto__` defined as an own data property | `std.Map` keys with no prototype; `__proto__` is an ordinary key; an existing key updates its value in place | no JS objects/prototypes; duplicate-key first-position behavior is tested |
| Snapshot ownership | `snapshot()` returns an independent plain value; snapshots never change afterwards | `snapshot()` returns `Option<view JsonValue>` borrowing the parser cache until the next `append()`; `.to_owned()` copies it into an independent value | Blood ownership/view model avoids forcing a clone on every call; copied snapshots remain immutable |
| Partial tool-call views | `ToolCallArgumentsStream.append`/`replace` return a JS object reference (a new object when the partial changed) | `append` returns `view JsonValue` into the stream's stored partial arguments; `replace` returns a `StreamReplace` whose `arguments` is owned; views are valid until the next mutating call | Blood has no shared mutable object references and returning a view avoids copying on every delta |
| Unicode strings | JS UTF-16 strings can hold lone surrogates; a `\uXXXX` high surrogate shows immediately as a lone UTF-16 unit and `JSON.parse` can retain it | Blood `str` holds Unicode scalars only: a high surrogate is held while the string is open and combined with a following low half; a lone high surrogate becomes U+FFFD at string end or before the next scalar, and a lone low surrogate becomes U+FFFD immediately | Blood strings cannot represent lone surrogates; this is the closest scalar representation of `String.fromCharCode`/`JSON.parse` |
| Partial vs final argument type | both use the same `JsonValue`/`ToolCall["arguments"]` type | partial `append`/`replace` return streaming `JsonValue`; `finish()` returns `ToolCallArguments` from `json_parse.blood` whose `arguments` is `std.json.Value` | the completed-call parser was ported earlier with `std.json.Value`; preserving its public API keeps the two modules compatible; callers convert between the two value models if they need to compare them |
| API shape | classes with methods and getters; `replace` returns an inline object type | structs with namespace methods taking `mut`; `StreamReplace` names the inline return type; `text()` is a method | Blood has no classes or structural inline object types; methods on structs are the package convention |
| Deep nesting test | iterative parser, cost test at depth 200,000 with a wall-clock limit | iterative parser unchanged; test uses a lower depth and no wall-clock threshold (see Tests) | VM/AOT test environment limits; this is a test-harness adaptation, not a parser behavior change |

No Blood capabilities or package dependencies are required. `JsonValue.Num` is
an `f64`, so a valid JSON number with a huge exponent can be non-finite, as it
can be with JavaScript `Number`; callers that require finite JSON data should
check `std.f64.is_finite`.

### Tests

`src/utils/streaming_json_tests.blood` contains 27 tests. Upstream
`streaming-json.test.ts` has 30 `it` cases plus one `it.each` table (74
partial-json/fixJson vectors) and the 316-document `json-test-suite.json`
fixture. 26 upstream cases are ported or adapted, and five are not ported:

1. `matches today's parseStreamingJson at every prefix of compact documents` —
   skipped because `parseStreamingJson` and its external partial-json dependency
   are out of scope; the same incomplete-prefix model is covered by the ported
   independent reference comparison and vectors.
2. `allocates linearly in the streamed text, never per accumulated text` —
   skipped; uses Node's `allocatedBytes`/GC helper, which has no equivalent in
   the Blood test engine.
3. `keeps very large open arrays linear by letting their preview lag` —
   skipped for the same allocation helper; the copy-credit and preview-lag
   implementation is ported unchanged.
4. `reads deep nesting without recursion and in linear time` — adapted to
   depth 200 with a functional traversal assertion and no wall-clock timing
   (upstream uses depth 200,000 and a 5-second threshold); the parser remains
   iterative.
5. `is collected with its snapshots once the stream is dropped` — skipped;
   Node `WeakRef`/`collectGarbage` helper.

The 74 vectors from the partial-json and fixJson tables in the upstream test
are ported with the same inputs and expected values. The 316 base64 documents
of `test/data/json-test-suite.json` are embedded unchanged and decoded in the
test. The 500-nested-arrays document (`i_structure_500_nested_arrays.json`) is
checked in its own test rather than in the fixture loop because combining that
deep snapshot with the decoded fixture vector in one test frame reaches the VM
test engine's value clone nesting limit; it is still checked at full-size, 1,
and 3-byte chunks and traversed to depth 500.

The upstream test vectors are attributed in their source comments to partial-json
(MIT, https://github.com/promplate/partial-json-parser-js) and fixJson
(Apache-2.0, https://github.com/vercel/ai); the fixture is the JSONTestSuite
data checked in with upstream `pi-ai`.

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

Not covered here: the other pi-ai modules (`parseStreamingJson` and its
partial-json dependency, types, providers), which are not ported yet.

Commands (run from the repository root or `packages/ai`; targets Blood 0.0.25):

```sh
blood check
blood test --engine vm   # runs without Clang
blood test               # AOT; requires Clang 16+
blood test --release
blood lint
```

The remaining upstream streaming tests that need `parseStreamingJson`, Node
GC/allocation helpers, or wall-clock thresholds are listed in the streaming
module tests section above.

Local verification with Blood 0.0.25: `blood check` ok, `blood lint` 0
findings, and `blood test`, `blood test --release` each passed 70/70 workspace
tests (56 in `pi_ai`, 14 in `pi_telemetry`). `blood test --engine vm` passed
70/70 with `--timeout='pi_telemetry.renders deep trees without recursive calls=60'`;
the pre-existing telemetry deep-tree case exceeds the default 30-second timeout
on this local Windows VM (it passes with 60 seconds and is unrelated to `pi_ai`).
