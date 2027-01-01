---
kind: benchmark
module: packages/ai/src/utils/sse.ts
blood: packages/ai/src/utils/sse.blood, packages/ai/bench/
owner: yukitakasama
branch: bench/ai/sse
issue: 12
date: 2027-01-01
---

# Claim: bench ai/sse

Benchmark the merged incremental server-sent-event decoder `SseDecoder`
(`packages/ai/src/utils/sse.blood`) against the upstream TypeScript
implementation in `@earendil-works/pi-ai` 1.12.0 running on Node.

Scope: fixtures, Blood `bench_sse_*` functions, Node baseline runner, raw
results under `packages/ai/bench/sse/results/`, and the SSE record in
`packages/ai/BENCHMARKS.md`. The existing completed-call JSON parser benchmark
and its record are not changed.
