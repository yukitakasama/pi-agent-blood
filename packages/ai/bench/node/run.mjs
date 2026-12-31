#!/usr/bin/env node
// Node baseline for the Blood benchmarks. Uses the pinned upstream package at
// @earendil-works/pi-ai 1.12.0, installed under bench/node (not committed).
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import { performance } from "node:perf_hooks";
import { repairJson, parseJsonWithRepair, parseToolCallArguments } from "@earendil-works/pi-ai/utils/json-parse";

const ROOT = new URL("../fixtures/", import.meta.url);
const fixtures = {};
for (const name of ["small_valid", "small_invalid", "typical_valid", "typical_invalid", "typical_control", "large_valid", "large_invalid"]) {
  fixtures[name] = await readFile(new URL(name + ".json", ROOT), "utf8");
}
const manifest = JSON.parse(await readFile(new URL("manifest.json", ROOT), "utf8"));
for (const entry of manifest) {
  const bytes = Buffer.byteLength(fixtures[entry.name], "utf8");
  if (bytes !== entry.bytes) throw new Error(`fixture ${entry.name}: ${bytes} != ${entry.bytes}`);
}
const upstreamPkg = JSON.parse(await readFile(new URL("./node_modules/@earendil-works/pi-ai/package.json", import.meta.url), "utf8"));
if (upstreamPkg.version !== "1.12.0") throw new Error(`expected upstream 1.12.0, got ${upstreamPkg.version}`);

let sink = 0;

function runRepair(iterations, input) {
  let acc = 0;
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    const out = repairJson(input);
    acc ^= out.length;
  }
  const elapsed = performance.now() - start;
  sink ^= acc;
  return elapsed;
}

function runParseJsonWithRepair(iterations, input) {
  let acc = 0;
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    const value = parseJsonWithRepair(input);
    acc ^= value !== null && typeof value === "object" ? 1 : 0;
  }
  const elapsed = performance.now() - start;
  sink ^= acc;
  return elapsed;
}

function runParseToolCallArguments(iterations, input) {
  let acc = 0;
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    const result = parseToolCallArguments(input);
    acc ^= result.argumentsError === undefined ? 1 : 0;
  }
  const elapsed = performance.now() - start;
  sink ^= acc;
  return elapsed;
}

const workloads = [
  { name: "repair_small_invalid", input: "small_invalid", run: runRepair },
  { name: "repair_typical_invalid", input: "typical_invalid", run: runRepair },
  { name: "repair_large_invalid", input: "large_invalid", run: runRepair },
  { name: "repair_typical_control", input: "typical_control", run: runRepair },
  { name: "parse_valid_small", input: "small_valid", run: runParseJsonWithRepair },
  { name: "parse_valid_typical", input: "typical_valid", run: runParseJsonWithRepair },
  { name: "parse_valid_large", input: "large_valid", run: runParseJsonWithRepair },
  { name: "parse_typical_invalid", input: "typical_invalid", run: runParseJsonWithRepair },
  { name: "parse_typical_control", input: "typical_control", run: runParseJsonWithRepair },
  { name: "tool_args_small_invalid", input: "small_invalid", run: runParseToolCallArguments },
  { name: "tool_args_valid_small", input: "small_valid", run: runParseToolCallArguments },
  { name: "tool_args_valid_typical", input: "typical_valid", run: runParseToolCallArguments },
  { name: "tool_args_valid_large", input: "large_valid", run: runParseToolCallArguments },
  { name: "tool_args_typical_invalid", input: "typical_invalid", run: runParseToolCallArguments },
  { name: "tool_args_typical_control", input: "typical_control", run: runParseToolCallArguments },
];

function median(sorted) {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

const TARGET_MS = 50;
const SAMPLES = 31;
const results = [];
for (const workload of workloads) {
  const input = fixtures[workload.input];
  const bytes = Buffer.byteLength(input, "utf8");
  // Calibrate, then round up to a comfortable iteration count.
  let iterations = 1;
  let elapsed = workload.run(iterations, input);
  while (elapsed < 10 && iterations < 1_000_000_000) {
    iterations *= 2;
    elapsed = workload.run(iterations, input);
  }
  iterations = Math.max(100, Math.ceil(iterations * (TARGET_MS / elapsed)));
  for (let w = 0; w < 5; w++) workload.run(iterations, input);
  const samples = [];
  for (let s = 0; s < SAMPLES; s++) {
    samples.push((workload.run(iterations, input) * 1e6) / iterations);
  }
  samples.sort((a, b) => a - b);
  const p50 = median(samples);
  const p95 = samples[Math.ceil(samples.length * 0.95) - 1];
  const entry = {
    workload: workload.name,
    fixture: workload.input,
    bytes,
    iterations_per_sample: iterations,
    samples: samples.length,
    ns_per_op_p50: p50,
    ns_per_op_p95: p95,
    ops_per_sec: 1e9 / p50,
    mb_per_sec: (bytes * 1e9) / p50 / 1e6,
  };
  results.push(entry);
  console.error(`${workload.name}: ${p50.toFixed(1)} ns/op p50, ${p95.toFixed(1)} ns/op p95, ${entry.mb_per_sec.toFixed(1)} MB/s`);
}

const cpuInfo = readFileSync("/proc/cpuinfo", "utf8");
const cpuCount = os.cpus().length || (cpuInfo.match(/^processor\s*:/gm) ?? []).length;
const output = {
  runtime: "node",
  node: process.version,
  v8: process.versions.v8,
  platform: process.platform,
  arch: process.arch,
  cpu: os.cpus()[0]?.model ?? "permission-limited in proot; see BENCHMARKS.md",
  cpu_count: cpuCount,
  upstream: { name: upstreamPkg.name, version: upstreamPkg.version },
  timestamp_utc: new Date().toISOString(),
  method: { target_ms: TARGET_MS, samples: SAMPLES, warmup_batches: 5, clock: "performance.now" },
  sink,
  results,
};
console.log(JSON.stringify(output, null, 2));