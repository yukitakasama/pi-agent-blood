---
kind: port
module: packages/telemetry/src/render.ts, packages/telemetry/test/render.test.ts, packages/telemetry/src/index.ts (stored-span data types only)
blood: packages/telemetry/src/render.blood, packages/telemetry/src/render_tests.blood, packages/telemetry/src/index.blood
owner: yukitakasama
branch: port/telemetry/render
issue: 7
date: 2027-01-01
---

# Claim: telemetry/render

Ports `renderTrace` and its cell-local helpers (`escaped`,
`microseconds`, `formatAttributes`) from `packages/telemetry/src/render.ts`,
with `packages/telemetry/test/render.test.ts` as the test source. It creates
the `pi_telemetry` package (`packages/telemetry`).

`render.ts` imports `StoredSpan` and `SpanAttributes` from `index.ts`; this
module therefore also carries the minimal stored-telemetry data types from
`index.ts` into `packages/telemetry/src/index.blood` (`AttributeValue`,
`SpanStatus`, `SpanError`, `StoredSpanEvent`, `StoredSpanLink`, `StoredSpan`,
and the attribute map representation). Those types cannot be split from this
module.

Out of scope: the rest of `index.ts` (context/span/store/metrics/propagation
contracts, typed-schema helpers), `noop.ts`, `metrics.ts`, `memory.ts`,
`testing/*`, and their tests. A later `telemetry/index` module can extend
`src/index.blood`.
