---
kind: port
module: packages/ai/src/utils/sse.ts, packages/ai/test/sse.test.ts
blood: packages/ai/src/utils/sse.blood, packages/ai/src/utils/sse_tests.blood
owner: yukitakasama
branch: port/ai/sse
issue: 9
date: 2027-01-01
---

# Claim: ai/sse

Ports the incremental server-sent-event decoder `SseDecoder` and the
`ServerSentEvent` type from `packages/ai/src/utils/sse.ts`, with
`packages/ai/test/sse.test.ts` as the test source. Adds
`packages/ai/src/utils/sse.blood` and `packages/ai/src/utils/sse_tests.blood`
to the existing `pi_ai` package.

`sse.ts` has no upstream value imports; the JavaScript `TextDecoder` /
`TextEncoder` used by the source and tests are replaced with Blood `std.bytes`
and `std.text` UTF-8 operations (documented in `MODULE.md`).

Out of scope: the rest of `packages/ai` (streaming JSON, types, providers, the
unported `utils/*` modules). The remaining `telemetry` modules are blocked on
Blood's missing async/Promise and dynamic interface dispatch/generic interface
method support, so this standalone file is the next portable module in an
existing package.
