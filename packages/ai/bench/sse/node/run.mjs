#!/usr/bin/env node
// Node baseline for the SSE decoder benchmark. Uses the pinned upstream
// package at @earendil-works/pi-ai 1.12.0, installed under bench/sse/node
// (not committed).
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import { performance } from "node:perf_hooks";
import { SseDecoder } from "@earendil-works/pi-ai/utils/sse";

const ROOT = new URL("../fixtures/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.json", ROOT), "utf8"));
const fixtures = {};
for (const entry of manifest) {
  const bytes = await readFile(new URL(entry.name + ".sse", ROOT));
  if (bytes.length !== entry.bytes) throw new Error(`fixture ${entry.name}: ${bytes.length} != ${entry.bytes}`);
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== entry.sha256) throw new Error(`fixture ${entry.name}: sha256 mismatch`);
  fixtures[entry.name] = new TextEncoder().encode(bytes.toString("utf8"));
}
const upstreamPkg = JSON.parse(
  await readFile(new URL("./node_modules/@earendil-works/pi-ai/package.json", import.meta.url), "utf8"),
);
if (upstreamPkg.version !== "1.12.0") throw new Error(`expected upstream 1.12.0, got ${upstreamPkg.version}`);

function makeChunks(bytes, chunkSize) {
  if (chunkSize === 0) return [bytes];
  const chunks = [];
  for (let start = 0; start < bytes.length; start += chunkSize) {
    chunks.push(bytes.subarray(start, Math.min(start + chunkSize, bytes.length)));
  }
  return chunks;
}

let sink = 0;

function checksumEvents(events, acc) {
  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    acc ^= event.data.length;
    acc ^= event.raw.length;
    if (event.event !== null) acc ^= event.event.length;
  }
  return acc;
}

function runSse(iterations, chunks) {
  let acc = 0;
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    const decoder = new SseDecoder();
    for (let c = 0; c < chunks.length; c++) {
      acc = checksumEvents(decoder.push(chunks[c]), acc);
    }
    acc = checksumEvents(decoder.end(), acc);
  }
  const elapsed = performance.now() - start;
  sink ^= acc;
  return elapsed;
}

const workloads = [
  { name: "sse_single_small", fixture: "small_single", chunkSize: 0, run: runSse },
  { name: "sse_typical_one_chunk", fixture: "typical_stream", chunkSize: 0, run: runSse },
  { name: "sse_typical_chunked_7", fixture: "typical_stream", chunkSize: 7, run: runSse },
  { name: "sse_large_stream_one_chunk", fixture: "large_stream", chunkSize: 0, run: runSse },
  { name: "sse_large_event_chunked_1024", fixture: "large_event", chunkSize: 1024, run: runSse },
  { name: "sse_unicode_chunked_5", fixture: "unicode_bom", chunkSize: 5, run: runSse },
  { name: "sse_crlf_boundary_1byte", fixture: "crlf_boundary", chunkSize: 1, run: runSse },
];

function median(sorted) {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

const TARGET_MS = 50;
const SAMPLES = 31;
const results = [];
for (const workload of workloads) {
  const entry = manifest.find((item) => item.name === workload.fixture);
  const chunks = makeChunks(fixtures[workload.fixture], workload.chunkSize);
  const bytes = entry.bytes;
  // Calibrate, then round up to a comfortable iteration count.
  let iterations = 1;
  let elapsed = workload.run(iterations, chunks);
  while (elapsed < 10 && iterations < 1_000_000_000) {
    iterations *= 2;
    elapsed = workload.run(iterations, chunks);
  }
  iterations = Math.max(100, Math.ceil(iterations * (TARGET_MS / elapsed)));
  for (let w = 0; w < 5; w++) workload.run(iterations, chunks);
  const samples = [];
  for (let s = 0; s < SAMPLES; s++) {
    samples.push((workload.run(iterations, chunks) * 1e6) / iterations);
  }
  samples.sort((a, b) => a - b);
  const p50 = median(samples);
  const p95 = samples[Math.ceil(samples.length * 0.95) - 1];
  const result = {
    workload: workload.name,
    fixture: workload.fixture,
    chunk_size: workload.chunkSize === 0 ? null : workload.chunkSize,
    bytes,
    iterations_per_sample: iterations,
    samples: samples.length,
    ns_per_op_p50: p50,
    ns_per_op_p95: p95,
    ops_per_sec: 1e9 / p50,
    mb_per_sec: (bytes * 1e9) / p50 / 1e6,
  };
  results.push(result);
  console.error(
    `${workload.name}: ${p50.toFixed(1)} ns/op p50, ${p95.toFixed(1)} ns/op p95, ${result.mb_per_sec.toFixed(1)} MB/s`,
  );
}

const output = {
  runtime: "node",
  node: process.version,
  v8: process.versions.v8,
  platform: process.platform,
  arch: process.arch,
  cpu: os.cpus()[0]?.model ?? "unknown",
  cpu_count: os.cpus().length,
  upstream: { name: upstreamPkg.name, version: upstreamPkg.version },
  timestamp_utc: new Date().toISOString(),
  method: { target_ms: TARGET_MS, samples: SAMPLES, warmup_batches: 5, clock: "performance.now" },
  sink,
  results,
};
console.log(JSON.stringify(output, null, 2));
