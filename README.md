# pi-agent-blood

> **Experimental partial backend port — not a complete Pi package and not a Pi
> agent.** This repository currently contains one small module: the completed
> tool-call JSON argument parser from Pi AI. It does not implement streaming
> parsing, providers, an agent loop, tools, sessions, or the `pi` application.

The package is `pi_ai` (Blood namespace `pi_ai`). It is pure: no services,
capabilities, FFI, network, filesystem access, or package dependencies.

Implemented:

- `repair_json` — Pi's `repairJson`: escape raw control characters inside JSON
  strings and double backslashes before invalid/truncated escapes.
- `parse_json_with_repair` — Pi's `parseJsonWithRepair` logic, returning
  `std.json.Value`.
- `parse_tool_call_arguments` — Pi's completed-call parser: parse an optional
  JSON argument string, accept only a JSON object, and return either the object
  or an error string that includes the received text.

Not implemented here: `parseStreamingJson`, `StreamingJsonParser`, partial-JSON
recovery, message/tool types, `transformMessages`, provider clients, SSE,
streaming event reduction, the agent loop, sessions, compaction, or anything UI
related. The frontend experiment lives in a separate repository,
`yukitakasama/pi-tui-blood`.

Source baseline: [Pi](https://github.com/earendil-works/pi),
`@earendil-works/pi-ai` 1.12.0, commit
`6549fef836a13f6e9e8a073761c809616e5dd19a`, `packages/ai/src/utils/json-parse.ts`.
Status: experimental, targets Blood v0.0.25. MIT licensed; see [NOTICE](NOTICE)
for the adapted upstream file and [MODULE.md](MODULE.md) for behavioral
divergences.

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

## Tests

```sh
export PATH=/root/.local/blood/v0.0.25:$PATH
blood check
blood test
blood test --release
blood lint
```

The suite ports upstream's five `parseToolCallArguments` cases and adds cases for
all 32 raw control characters, valid/invalid/truncated escapes, text inside and
outside strings, Unicode and surrogate pairs, idempotence, valid-JSON identity,
empty/missing input, non-object rejection, truncated input, the `std.json`
depth limit, and embedded benchmark fixtures.

## Benchmarks

`bench/` compares this module with the pinned upstream package on identical
fixtures. See [BENCHMARKS.md](BENCHMARKS.md) for the environment, commands,
workloads, full p50/p95 table, and caveats. Raw results are in
`bench/results/`. In the recorded pinned run, Blood's p50 was faster on every
measured row (1.61x to 9.77x); this is a module microbenchmark, not an agent-level
claim.

## Repository layout

- `json_parse.blood` — the ported module.
- `json_parse_tests.blood` — tests.
- `bench/` — fixture generator, shared fixtures, Blood benchmarks, pinned Node
  baseline, and raw results.
- `MODULE.md` — upstream mapping and behavioral divergences.
- `BENCHMARKS.md` — performance results and method.
- `LICENSE`, `NOTICE` — licensing and adaptation notice.

## License

MIT. Portions are adapted from Pi, Copyright (c) 2026 Earendil Inc., licensed
under the MIT License. See [LICENSE](LICENSE), [NOTICE](NOTICE), and
[BENCHMARKS.md](BENCHMARKS.md).
