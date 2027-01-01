---
kind: benchmark
module: packages/telemetry/src/render.ts
blood: packages/telemetry/src/render.blood, packages/telemetry/bench/
owner: yukitakasama
branch: bench/telemetry/render
issue: 13
date: 2027-01-01
---

# Claim: bench telemetry/render

Benchmark the merged trace renderer `render_trace`
(`packages/telemetry/src/render.blood`) against the upstream TypeScript
implementation in `@earendil-works/pi-telemetry` 1.12.0 running on Node.

Scope: fixtures, Blood `bench_render_*` functions, Node baseline runner, raw
results under `packages/telemetry/bench/results/`, and
`packages/telemetry/BENCHMARKS.md`.
