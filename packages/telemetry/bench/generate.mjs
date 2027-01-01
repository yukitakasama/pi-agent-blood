#!/usr/bin/env node
// Generates the shared telemetry benchmark fixtures and the embedded Blood
// fixture constructors. Both the Blood and Node benchmarks consume the same
// logical spans. Run with:
//   node bench/generate.mjs
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";

const str = (value) => ({ kind: "str", value });
const num = (value) => ({ kind: "num", value });
const bool = (value) => ({ kind: "bool", value });
const strs = (value) => ({ kind: "strs", value });
const nums = (value) => ({ kind: "nums", value });
const bools = (value) => ({ kind: "bools", value });

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function shuffle(items, random) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function span(fields) {
  return {
    id: fields.id,
    traceId: fields.traceId ?? "trace-1",
    parentId: fields.parentId ?? null,
    name: fields.name,
    startedMs: fields.startedMs,
    endedMs: fields.endedMs,
    attributes: fields.attributes ?? [],
    events: fields.events ?? [],
    links: fields.links ?? [],
    status: fields.status ?? { status: "ok" },
  };
}

function event(name, timeMs, attributes = []) {
  return { name, timeMs, attributes };
}

function link(traceId, spanId, attributes = null) {
  return { traceId, spanId, attributes };
}

function smallTrace() {
  const root = span({
    id: "root",
    traceId: "trace-small",
    name: "request",
    startedMs: 1000.0,
    endedMs: 1020.0,
    attributes: [
      ["http.method", str("GET")],
      ["http.route", str("/items")],
      ["retry.count", num(2)],
      ["cached", bool(false)],
      ["tags", strs(["a", "b"])],
      ["sizes", nums([1, 2.5])],
      ["flags", bools([true, false])],
      ["missing", null],
    ],
    events: [event("checkpoint", 2.0, [["phase", str("tools")]])],
    links: [
      link("remote-trace", "remote", [["reason", str("steer")]]),
      link("other-trace", "other"),
    ],
  });
  const first = span({
    id: "first",
    traceId: "trace-small",
    parentId: "root",
    name: "first",
    startedMs: 1005.0,
    endedMs: 1009.5,
    status: { status: "error", error: { name: "Error", message: "failed call" } },
  });
  const nested = span({
    id: "nested",
    traceId: "trace-small",
    parentId: "first",
    name: "nested",
    startedMs: 1006.0,
    endedMs: 1007.0,
  });
  const second = span({
    id: "second",
    traceId: "trace-small",
    parentId: "root",
    name: "second",
    startedMs: 1010.0,
    endedMs: 1012.0,
    status: { status: "error" },
  });
  const third = span({
    id: "third",
    traceId: "trace-small",
    parentId: "root",
    name: "third",
    startedMs: 1012.0,
    endedMs: 1015.25,
    attributes: [["status.code", num(200)], ["note", str('line one\n"line two"')]],
  });
  const external = span({
    id: "external",
    traceId: "trace-small",
    parentId: "missing-parent",
    name: "external root",
    startedMs: 990.0,
    endedMs: 995.0,
  });
  const leaf = span({
    id: "leaf",
    traceId: "trace-small",
    parentId: "second",
    name: "leaf",
    startedMs: 1011.0,
    endedMs: 1011.125,
  });
  const sibling = span({
    id: "sibling",
    traceId: "trace-small",
    parentId: "first",
    name: "sibling",
    startedMs: 1007.5,
    endedMs: 1008.0,
  });
  // Deliberately unordered: roots and children are sorted by start time.
  return [second, nested, first, third, root, leaf, external, sibling];
}

function typicalTrace() {
  const random = rng(0x51e5);
  const spans = [];
  const controlName = "tool\ncall\u0001";
  const unicodeName = "proc\u00e9d\u00e9-\u{1f600}";
  const controlKey = "bad\u0007key";
  for (let rootIndex = 0; rootIndex < 4; rootIndex++) {
    const traceId = `trace-${rootIndex}`;
    const rootId = `t${rootIndex}-root`;
    const rootStart = 1000 + rootIndex * 37.25;
    spans.push(
      span({
        id: rootId,
        traceId,
        name: rootIndex === 0 ? unicodeName : `request-${rootIndex}`,
        startedMs: rootStart,
        endedMs: rootStart + 20.0,
        attributes: [
          ["http.method", str(rootIndex % 2 === 0 ? "GET" : "POST")],
          ["http.route", str(`/items/${rootIndex}`)],
          ["retry.count", num(rootIndex)],
          ["cached", bool(rootIndex % 2 === 0)],
          ["tags", strs(["a", "b", `r${rootIndex}`])],
          ["sizes", nums([1, 2.5, rootIndex])],
          ["flags", bools([true, false])],
          ["missing", null],
          [controlKey, str("control key")],
        ],
        events: [event("checkpoint", 2.0, [["phase", str("tools")]])],
        links: [
          link(`remote-${rootIndex}`, `remote:${rootIndex}`, [["reason", str("steer")]]),
          link("other-trace", "other"),
        ],
        status:
          rootIndex === 3
            ? { status: "error", error: { name: "Error", message: "root failed\nsecond line" } }
            : { status: "ok" },
      }),
    );
    for (let childIndex = 1; childIndex <= 15; childIndex++) {
      const id = `t${rootIndex}-${childIndex}`;
      const parentId = childIndex <= 4 ? rootId : `t${rootIndex}-${((childIndex - 1) % 4) + 1}`;
      const start = rootStart + childIndex * 0.75 + (childIndex % 3) * 0.0004;
      const isSpecial = childIndex === 5;
      const attributes = [
        ["tool.name", str(isSpecial ? controlName : `tool-${childIndex % 7}`)],
        ["attempt", num(childIndex % 4)],
        ["duration.ms", num(0.125 * childIndex)],
      ];
      if (childIndex % 4 === 0) {
        attributes.push(["flag", bool(childIndex % 8 === 0)]);
        attributes.push(["labels", strs([`l${childIndex}`, "x"])]);
      }
      if (childIndex % 5 === 0) attributes.push(["missing", null]);
      const events = [];
      if (childIndex % 3 === 0) {
        events.push(event("tick", 0.5 * childIndex, [["step", num(childIndex)]]));
      }
      if (childIndex % 6 === 0) {
        events.push(event("done", 0.75 * childIndex));
      }
      const links = [];
      if (childIndex % 5 === 0) {
        links.push(
          link(`trace-${(rootIndex + 1) % 4}`, `t${(rootIndex + 1) % 4}-${childIndex % 4 + 1}`, [
            ["kind", str("handoff")],
          ]),
        );
      }
      let status = { status: "ok" };
      if (childIndex % 7 === 0) {
        status =
          childIndex % 14 === 0
            ? { status: "error", error: { name: "TimeoutError", message: "timed out\u0001" } }
            : { status: "error" };
      }
      spans.push(
        span({
          id,
          traceId,
          parentId,
          name: childIndex === 5 ? controlName : `span-${rootIndex}-${childIndex}`,
          startedMs: start,
          endedMs: start + 0.5 + (childIndex % 5) * 0.125,
          attributes,
          events,
          links,
          status,
        }),
      );
    }
    // A few extra children sharing a start time exercise stable ordering.
    for (let equalIndex = 0; equalIndex < 2; equalIndex++) {
      const id = `t${rootIndex}-eq${equalIndex}`;
      spans.push(
        span({
          id,
          traceId,
          parentId: rootId,
          name: `equal-${equalIndex}`,
          startedMs: rootStart + 10.0,
          endedMs: rootStart + 11.0 + equalIndex,
          attributes: [["equal", bool(true)]],
        }),
      );
    }
  }
  return shuffle(spans, random);
}

function largeTrace() {
  const random = rng(0x1a26e);
  const spans = [];
  for (let rootIndex = 0; rootIndex < 8; rootIndex++) {
    const traceId = `trace-large-${rootIndex}`;
    const rootId = `l${rootIndex}-root`;
    const rootStart = 5000 + rootIndex * 100.0;
    spans.push(
      span({
        id: rootId,
        traceId,
        name: `root-${rootIndex}`,
        startedMs: rootStart,
        endedMs: rootStart + 90.0,
        attributes: [
          ["service.name", str(`svc-${rootIndex % 4}`)],
          ["http.method", str(rootIndex % 2 === 0 ? "GET" : "POST")],
          ["retry.count", num(rootIndex % 3)],
          ["cached", bool(rootIndex % 2 === 0)],
        ],
        events: [event("start", 0.0, [["phase", str("root")]])],
        links: rootIndex % 2 === 0 ? [link(`remote-${rootIndex}`, `remote:${rootIndex}`)] : [],
        status:
          rootIndex % 4 === 3
            ? { status: "error", error: { name: "Error", message: `root ${rootIndex} failed` } }
            : { status: "ok" },
      }),
    );
    for (let childIndex = 0; childIndex < 7; childIndex++) {
      const childId = `l${rootIndex}-c${childIndex}`;
      const childStart = rootStart + 2.0 + childIndex * 10.0;
      spans.push(
        span({
          id: childId,
          traceId,
          parentId: rootId,
          name: `child-${rootIndex}-${childIndex}`,
          startedMs: childStart,
          endedMs: childStart + 8.5,
          attributes: [
            ["tool.name", str(`tool-${childIndex % 5}`)],
            ["attempt", num(childIndex % 4)],
            ["duration.ms", num(1.25 * (childIndex + 1))],
          ],
          events:
            childIndex % 3 === 0
              ? [event("progress", 1.5, [["step", num(childIndex)]])]
              : [],
          links:
            childIndex % 4 === 0
              ? [link(`trace-large-${(rootIndex + 1) % 8}`, `l${(rootIndex + 1) % 8}-c0`, [["kind", str("handoff")]])]
              : [],
          status:
            childIndex % 6 === 5
              ? { status: "error", error: { name: "ToolError", message: "tool failed" } }
              : { status: "ok" },
        }),
      );
      for (let grandIndex = 0; grandIndex < 6; grandIndex++) {
        const grandId = `l${rootIndex}-c${childIndex}-g${grandIndex}`;
        const grandStart = childStart + 0.5 + grandIndex * 1.0;
        const attributes = [
          ["db.system", str(grandIndex % 2 === 0 ? "postgres" : "redis")],
          ["rows", num(grandIndex * 7)],
        ];
        if (grandIndex % 2 === 0) attributes.push(["ok", bool(true)]);
        spans.push(
          span({
            id: grandId,
            traceId,
            parentId: childId,
            name: `leaf-${rootIndex}-${childIndex}-${grandIndex}`,
            startedMs: grandStart,
            endedMs: grandStart + 0.625,
            attributes,
            events:
              grandIndex % 4 === 0
                ? [event("db.query", 0.25, [["rows", num(grandIndex * 7)]])]
                : [],
            status:
              grandIndex % 5 === 4
                ? { status: "error", error: { name: "DbError", message: "query failed" } }
                : { status: "ok" },
          }),
        );
      }
    }
  }
  return shuffle(spans, random);
}

function duplicateTrace() {
  const random = rng(0xd0b1e);
  const base = [];
  for (let index = 0; index < 100; index++) {
    const id = `dup-${index}`;
    const rootIndex = index % 5;
    const parentId = index < 5 ? null : `dup-${rootIndex}`;
    base.push(
      span({
        id,
        traceId: `trace-dup-${rootIndex}`,
        parentId,
        name: `base-${index}`,
        startedMs: 2000 + (index % 10) * 5.0,
        endedMs: 2000 + (index % 10) * 5.0 + 4.0,
        attributes: [["index", num(index)], ["root", bool(index < 5)]],
        events: index % 10 === 0 ? [event("dup", 1.0)] : [],
      }),
    );
  }
  const spans = [];
  for (const original of base) {
    for (let version = 0; version < 3; version++) {
      spans.push({
        ...original,
        name: `${original.name}-v${version}`,
        endedMs: original.startedMs + 1.0 + version,
        attributes: [
          ["index", num(Number(original.attributes[0][1].value))],
          ["version", num(version)],
        ],
        events:
          original.events.length > 0
            ? [event(`dup-v${version}`, 0.5 + version)]
            : [],
      });
    }
  }
  return shuffle(spans, random);
}

function deepTrace() {
  const spans = [];
  for (let depth = 0; depth < 200; depth++) {
    const attributes = depth % 10 === 0 ? [["depth", num(depth)]] : [];
    spans.push(
      span({
        id: `deep-${depth}`,
        traceId: "trace-deep",
        parentId: depth === 0 ? null : `deep-${depth - 1}`,
        name: `level-${depth}`,
        startedMs: depth * 10.0,
        endedMs: depth * 10.0 + 5.0,
        attributes,
      }),
    );
  }
  return spans.reverse();
}

const fixtures = {
  small: smallTrace(),
  typical: typicalTrace(),
  large: largeTrace(),
  duplicates: duplicateTrace(),
  deep: deepTrace(),
};

function bloodString(text) {
  let out = '"';
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (cp < 0x20 || cp >= 0x7f) out += "\\u{" + cp.toString(16) + "}";
    else out += ch;
  }
  return out + '"';
}

function bloodNumber(value) {
  if (Number.isInteger(value)) return `${value}.0`;
  let text = String(value);
  if (!/[.eE]/.test(text)) text += ".0";
  return text;
}

function bloodValue(value) {
  switch (value.kind) {
    case "str":
      return `AttributeValue.Str(${bloodString(value.value)})`;
    case "num":
      return `AttributeValue.Num(${bloodNumber(value.value)})`;
    case "bool":
      return `AttributeValue.Bool(${value.value})`;
    case "strs":
      return `AttributeValue.Strs([${value.value.map(bloodString).join(", ")}])`;
    case "nums":
      return `AttributeValue.Nums([${value.value.map(bloodNumber).join(", ")}])`;
    case "bools":
      return `AttributeValue.Bools([${value.value.join(", ")}])`;
    default:
      throw new Error(`unknown attribute kind: ${value.kind}`);
  }
}

function bloodAttributes(entries) {
  if (entries.length === 0) return "fixture_map([])";
  const items = entries.map(
    ([key, value]) => `(${bloodString(key)}, ${value === null ? ".None" : `.Some(${bloodValue(value)})`})`,
  );
  return `fixture_map([${items.join(", ")}])`;
}

function bloodEvent(ev) {
  return `StoredSpanEvent { name: ${bloodString(ev.name)}, time_ms: ${bloodNumber(ev.timeMs)}, attributes: ${bloodAttributes(ev.attributes)} }`;
}

function bloodLink(linkValue) {
  const attributes =
    linkValue.attributes === null
      ? ".None"
      : `.Some(${bloodAttributes(linkValue.attributes)})`;
  return `StoredSpanLink { trace_id: ${bloodString(linkValue.traceId)}, span_id: ${bloodString(linkValue.spanId)}, attributes: ${attributes} }`;
}

function bloodStatus(status) {
  if (status.status === "ok") return ".Ok";
  if (status.error === undefined) return ".Error(.None)";
  return `.Error(.Some(SpanError { name: ${bloodString(status.error.name)}, message: ${bloodString(status.error.message)} }))`;
}

function bloodSpan(spanValue) {
  const parent =
    spanValue.parentId === null ? ".None" : `.Some(${bloodString(spanValue.parentId)})`;
  return [
    "StoredSpan {",
    `        id: ${bloodString(spanValue.id)},`,
    `        trace_id: ${bloodString(spanValue.traceId)},`,
    `        parent_id: ${parent},`,
    `        name: ${bloodString(spanValue.name)},`,
    `        started_ms: ${bloodNumber(spanValue.startedMs)},`,
    `        ended_ms: ${bloodNumber(spanValue.endedMs)},`,
    `        attributes: ${bloodAttributes(spanValue.attributes)},`,
    `        events: [${spanValue.events.map(bloodEvent).join(", ")}],`,
    `        links: [${spanValue.links.map(bloodLink).join(", ")}],`,
    `        status: ${bloodStatus(spanValue.status)},`,
    "    }",
  ].join("\n");
}

const dir = new URL("./fixtures/", import.meta.url);
await mkdir(dir, { recursive: true });

const manifest = [];
let blood = `// Generated by bench/generate.mjs. Do not edit by hand.
// Embedded constructors for bench/fixtures/*.json; both sides build the same
// logical spans. Used because bench functions cannot read files.
namespace pi_telemetry

priv fn fixture_map(move entries: Vec<(str, Option<AttributeValue>)>) -> std.Map<str, Option<AttributeValue>> {
    let map = std.Map.new<str, Option<AttributeValue>>()
    for entry in move entries {
        map.insert(entry.0, entry.1)
    }
    map
}

`;
for (const [name, spans] of Object.entries(fixtures)) {
  const json = JSON.stringify({ spans }, null, 2) + "\n";
  const bytes = Buffer.from(json, "utf8");
  await writeFile(new URL(name + ".json", dir), bytes);
  manifest.push({
    name,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
  blood += `pub fn fixture_${name}_bytes() -> u64 {\n    ${bytes.length}u64\n}\n\n`;
  blood += `pub fn fixture_${name}() -> Vec<StoredSpan> {\n    let spans: Vec<StoredSpan> = []\n`;
  for (const spanValue of spans) {
    blood += `    spans.push(${bloodSpan(spanValue)})\n`;
  }
  blood += `    spans\n}\n\n`;
}
await writeFile(new URL("manifest.json", dir), JSON.stringify(manifest, null, 2) + "\n");
await writeFile(new URL("./fixtures.blood", import.meta.url), blood);
for (const entry of manifest) {
  console.log(`${entry.name}\t${entry.bytes} B\t${entry.sha256}`);
}
