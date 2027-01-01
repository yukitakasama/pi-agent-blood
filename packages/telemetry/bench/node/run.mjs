#!/usr/bin/env node
// Node baseline for the telemetry trace-renderer benchmark. Uses the pinned
// upstream package at @earendil-works/pi-telemetry 1.12.0, installed under
// bench/node (not committed).
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import { performance } from "node:perf_hooks";
import { renderTrace } from "@earendil-works/pi-telemetry/render";

const ROOT = new URL("../fixtures/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.json", ROOT), "utf8"));
const fixtures = {};
for (const entry of manifest) {
  const bytes = await readFile(new URL(entry.name + ".json", ROOT));
  if (bytes.length !== entry.bytes) throw new Error(`fixture ${entry.name}: ${bytes.length} != ${entry.bytes}`);
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== entry.sha256) throw new Error(`fixture ${entry.name}: sha256 mismatch`);
  fixtures[entry.name] = JSON.parse(bytes.toString("utf8"));
}
const upstreamPkg = JSON.parse(
  await readFile(new URL("./node_modules/@earendil-works/pi-telemetry/package.json", import.meta.url), "utf8"),
);
if (upstreamPkg.version !== "1.12.0") throw new Error(`expected upstream 1.12.0, got ${upstreamPkg.version}`);

function decodeValue(value) {
  switch (value.kind) {
    case "str":
      return value.value;
    case "num":
      return value.value;
    case "bool":
      return value.value;
    case "strs":
    case "nums":
    case "bools":
      return value.value.slice();
    default:
      throw new Error(`unknown attribute kind: ${value.kind}`);
  }
}

function buildAttributes(entries) {
  const attributes = {};
  for (const [key, value] of entries) {
    attributes[key] = value === null ? undefined : decodeValue(value);
  }
  return attributes;
}

function buildSpans(fixture) {
  return fixture.spans.map((span) => ({
    id: span.id,
    traceId: span.traceId,
    ...(span.parentId === null ? {} : { parentId: span.parentId }),
    name: span.name,
    startedMs: span.startedMs,
    endedMs: span.endedMs,
    attributes: buildAttributes(span.attributes),
    events: span.events.map((event) => ({
      name: event.name,
      timeMs: event.timeMs,
      attributes: buildAttributes(event.attributes),
    })),
    links: span.links.map((link) => ({
      traceId: link.traceId,
      spanId: link.spanId,
      ...(link.attributes === null ? {} : { attributes: buildAttributes(link.attributes) }),
    })),
    status:
      span.status.status === "ok"
        ? { status: "ok" }
        : span.status.error === undefined
          ? { status: "error" }
          : { status: "error", error: { ...span.status.error } },
  }));
}

let sink = 0;

function runRender(iterations, spans) {
  let acc = 0;
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    const out = renderTrace(spans);
    acc ^= out.length;
  }
  const elapsed = performance.now() - start;
  sink ^= acc;
  return elapsed;
}

const workloads = [
  { name: "render_small", fixture: "small", run: runRender },
  { name: "render_typical", fixture: "typical", run: runRender },
  { name: "render_large", fixture: "large", run: runRender },
  { name: "render_duplicates", fixture: "duplicates", run: runRender },
  { name: "render_deep", fixture: "deep", run: runRender },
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
  const spans = buildSpans(fixtures[workload.fixture]);
  const bytes = entry.bytes;
  // Calibrate, then round up to a comfortable iteration count.
  let iterations = 1;
  let elapsed = workload.run(iterations, spans);
  while (elapsed < 10 && iterations < 1_000_000_000) {
    iterations *= 2;
    elapsed = workload.run(iterations, spans);
  }
  iterations = Math.max(100, Math.ceil(iterations * (TARGET_MS / elapsed)));
  for (let w = 0; w < 5; w++) workload.run(iterations, spans);
  const samples = [];
  for (let s = 0; s < SAMPLES; s++) {
    samples.push((workload.run(iterations, spans) * 1e6) / iterations);
  }
  samples.sort((a, b) => a - b);
  const p50 = median(samples);
  const p95 = samples[Math.ceil(samples.length * 0.95) - 1];
  const result = {
    workload: workload.name,
    fixture: workload.fixture,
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
