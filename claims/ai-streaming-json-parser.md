---
kind: port
module: packages/ai/src/utils/streaming-json.ts, packages/ai/test/streaming-json.test.ts, packages/ai/test/data/json-test-suite.json
blood: packages/ai/src/utils/streaming_json.blood, packages/ai/src/utils/streaming_json_tests.blood
owner: yukitakasama
branch: port/ai/streaming-json-parser
issue: 11
date: 2027-01-01
---

# Claim: ai/streaming-json-parser

Ports `StreamingJsonParser`, `ToolCallArgumentsStream`, and the
`JsonValue`/`JsonPath`/`JsonChange` types from
`packages/ai/src/utils/streaming-json.ts`, with
`packages/ai/test/streaming-json.test.ts` and the
`packages/ai/test/data/json-test-suite.json` fixture as test sources. Adds
`packages/ai/src/utils/streaming_json.blood` and
`packages/ai/src/utils/streaming_json_tests.blood` to the existing `pi_ai`
package.

`streaming-json.ts` only imports `parseToolCallArguments` from
`utils/json-parse.ts`, already ported as `pi_ai.parse_tool_call_arguments`. The
`JsonValue` type is defined locally in `streaming_json.blood` because
`src/types.ts` is not ported.

Out of scope: `parseStreamingJson` and its partial-json dependency,
`test/streaming-tool-arguments.test.ts` (needs provider APIs and async streams
that are not ported), the Node-only memory/GC helpers in the upstream test, and
the rest of `packages/ai` (types, providers, the unported `utils/*` modules).
