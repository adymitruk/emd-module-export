import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");

const compile = require(path.join(repoRoot, "diagram/compile.js"));
const builder = require(path.join(repoRoot, "diagram/builder.js"));
const { extractModel } = require("./model.js");
const exporters = require("./exporters.js");

test("export module produces valid Lucidchart, Google Drawings/SVG, Miro, draw.io, Excalidraw, and Mermaid outputs", () => {
  const md = fs.readFileSync(
    path.join(repoRoot, "projects/unconference-organizer/EMD.md"),
    "utf8"
  );
  const events = compile.emdToEvents(md);
  const state = builder.projectEvents(events);
  const model = extractModel(state);

  assert.equal(model.title, "Unconference organizer");
  assert.equal(model.slices.length, 72);
  assert.ok(model.workflows.length >= 6);
  assert.ok(model.cards.length > 50);
  assert.ok(model.flows.length > 60);

  // Lucidchart clipboard HTML
  const lucidHtml = exporters.toLucidClipboardHtml(model);
  assert.ok(lucidHtml.startsWith('<span data-lucid-type="application/vnd.lucid.chart.objects"'));
  assert.ok(lucidHtml.includes("data-lucid-content="));
  const match = lucidHtml.match(/data-lucid-content="([^"]+)"/);
  assert.ok(match);
  const decoded = match[1]
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
  const parsed = JSON.parse(decoded);
  assert.ok(Array.isArray(parsed.Objects) && parsed.Objects.length > 50);
  assert.ok(parsed.Objects.some((o) => o.IsBlock && o.Action.Class === "UI2BrowserBlock"));
  assert.ok(parsed.Objects.some((o) => o.IsBlock && o.Action.Class === "ProcessBlock"));
  assert.ok(parsed.Objects.some((o) => o.IsLine && o.Action.Action === "CreateLine"));

  // Lucidchart .lucid Standard Import ZIP
  const zipBytes = exporters.toLucidZip(model);
  assert.ok(zipBytes instanceof Uint8Array);
  assert.equal(zipBytes[0], 0x50); // 'P'
  assert.equal(zipBytes[1], 0x4b); // 'K'
  const zipText = Buffer.from(zipBytes).toString("utf8");
  assert.ok(zipText.includes("document.json"));
  assert.ok(zipText.includes("Unconference organizer"));

  // draw.io XML
  const drawio = exporters.toDrawioXml(model);
  assert.ok(drawio.includes("<mxGraphModel"));
  assert.ok(drawio.includes("edgeStyle=orthogonalEdgeStyle"));

  // Excalidraw clipboard + file JSON
  const exc = JSON.parse(exporters.toExcalidrawClipboardJson(model));
  assert.equal(exc.type, "excalidraw/clipboard");
  assert.ok(exc.elements.some((e) => e.type === "arrow"));

  // Miro TSV, HTML table, CSV
  const tsv = exporters.toMiroTsv(model);
  assert.ok(tsv.includes("SLC 1\tSLC 2"));
  const miroHtml = exporters.toMiroClipboardHtml(model);
  assert.ok(miroHtml.startsWith("<table><tbody><tr><th>Lane / Slice</th>"));
  const csv = exporters.toMiroCsv(model);
  assert.ok(csv.startsWith("Slice,Band,Lane,Type,Title,Fields"));

  // Mermaid
  const mmd = exporters.toMermaid(model);
  assert.ok(mmd.startsWith("flowchart LR"));
  assert.ok(mmd.includes("subgraph WFL1"));

  // Vector SVG (Google Drawings / download)
  const svg = exporters.toSvg(model);
  assert.ok(svg.startsWith("<svg "));
  assert.ok(svg.includes("</svg>"));
  assert.ok(svg.includes("Setup Wizard"));
});

test("export module merges 2-slice PRO unit at the seam with full RMO->PRO->COM->EVT flow and vector gear", () => {
  const events = [
    { type: "BoardTitleSet", title: "Cross-Service PRO" },
    { type: "UserAdded", name: "Alex (Admin)", lane: "alex" },
    { type: "ServiceAdded", name: "Orders", lane: "orders" },
    { type: "ServiceAdded", name: "Billing", lane: "billing" },
    { type: "WorkflowAdded", goal: "Place and bill order" },
    { type: "SliceAdded", wflIndex: 0, sliceType: "com", at: 1, autoPlaceholder: true },
    { type: "SliceAdded", wflIndex: 0, sliceType: "pro", at: 2, autoPlaceholder: true },
  ];
  const state = builder.projectEvents(events);
  // Join SLC1 EVT (Orders) -> SLC2 TODO RMO
  const evt1 = Object.values(state.cardsById).find((c) => c.slc === 1 && c.kind === "evt");
  const rmo2 = Object.values(state.cardsById).find((c) => c.slc === 2 && c.kind === "rmo");
  builder.applyEvent(state, { type: "JoinAdded", fromId: evt1.id, toId: rmo2.id });
  // Move SLC3 EVT into Billing service
  const evt3 = Object.values(state.cardsById).find((c) => c.slc === 3 && c.kind === "evt");
  builder.applyEvent(state, { type: "CardMovedLane", cardId: evt3.id, lane: "billing" });
  builder.applyEvent(state, { type: "CardRenamed", cardId: "pro-processor", title: "Order Biller" });

  const model = extractModel(state);
  const pros = model.cards.filter((c) => c.kind === "pro");
  assert.equal(pros.length, 1, "PRO halves merge into one unified gear card");
  assert.equal(pros[0].title, "Order Biller");
  assert.ok(
    model.flows.some((f) => f.fromId === rmo2.id && f.toId === pros[0].id),
    "flow enters merged PRO from TODO RMO"
  );
  assert.ok(
    model.flows.some((f) => f.fromId === pros[0].id && f.edgeKind === "pro-out"),
    "flow exits merged PRO into COM"
  );

  const svg = exporters.toSvg(model);
  assert.ok(svg.includes("fill-rule=\"evenodd\""), "SVG renders vector 8-tooth gear for PRO");
  assert.ok(svg.includes("Order Biller"));
});

test("data-introducing PRO exports as white rounded card with property text and split gear below in SVG", () => {
  const state = builder.projectEvents([
    { type: "BoardTitleSet", title: "White PRO Export" },
    { type: "ServiceAdded", name: "Payments", lane: "payments" },
    { type: "WorkflowAdded", goal: "Pay" },
    { type: "SliceAdded", wflIndex: 0, sliceType: "pro", at: 1, autoPlaceholder: true },
  ]);
  const proPair = builder.findProPairs(state)[0];
  builder.applyEvent(state, { type: "CardRenamed", cardId: proPair.leftProId, title: "Process Payment" });
  builder.applyEvent(state, {
    type: "CardPropsSet",
    cardId: proPair.leftProId,
    props: [{ name: "status", value: "Paid" }],
  });

  const model = extractModel(state);
  const proCard = model.cards.find((c) => c.kind === "pro");
  assert.equal(proCard.hasBody, true);
  assert.equal(proCard.fill, "#ffffff");
  assert.ok(proCard.bodyLines.includes("status: Paid"));

  const svg = exporters.toSvg(model);
  assert.ok(svg.includes('fill="#ffffff"'), "white card rect for data-introducing PRO");
  assert.ok(svg.includes("status: Paid"), "property text included inside PRO card");
  assert.ok(!svg.includes("scale(0.45)"), "split gear rendered at full size below white PRO card");
  assert.ok(svg.includes('fill-rule="evenodd"'), "split vector gear path present below PRO card");
  assert.ok(svg.includes('<line x1="24" y1="2" x2="24" y2="46"'), "seam divider on split gear below PRO card");
});

test("toPptxWithMeta emits valid OOXML package without <a:tbl>, schemeClr, or duplicate IDs", () => {
  const md = fs.readFileSync(path.join(repoRoot, "projects/unconference-organizer/EMD.md"), "utf8");
  const state = builder.projectEvents(compile.emdToEvents(md));
  const model = extractModel(state);
  const { bytes, widthPx, heightPx } = exporters.toPptxWithMeta(model);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.ok(widthPx >= 640 && heightPx >= 360);

  const buf = Buffer.from(bytes);
  const eocdOff = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocdOff >= 22);
  const entryCount = buf.readUInt16LE(eocdOff + 10);
  const cdOff = buf.readUInt32LE(eocdOff + 16);
  const files = new Map();
  let pos = cdOff;
  for (let i = 0; i < entryCount; i++) {
    assert.equal(buf.readUInt32LE(pos), 0x02014b50);
    const usize = buf.readUInt32LE(pos + 24);
    const nlen = buf.readUInt16LE(pos + 28);
    const elen = buf.readUInt16LE(pos + 30);
    const klen = buf.readUInt16LE(pos + 32);
    const lhOff = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nlen).toString("utf8");
    pos += 46 + nlen + elen + klen;
    const lnlen = buf.readUInt16LE(lhOff + 26);
    const lelen = buf.readUInt16LE(lhOff + 28);
    const dStart = lhOff + 30 + lnlen + lelen;
    files.set(name, buf.subarray(dStart, dStart + usize).toString("utf8"));
  }

  for (const req of [
    "[Content_Types].xml",
    "_rels/.rels",
    "ppt/presentation.xml",
    "ppt/_rels/presentation.xml.rels",
    "ppt/slideMasters/slideMaster1.xml",
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    "ppt/slideLayouts/slideLayout1.xml",
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    "ppt/theme/theme1.xml",
    "ppt/slides/slide1.xml",
    "ppt/slides/_rels/slide1.xml.rels",
  ]) {
    assert.ok(files.has(req), `missing OOXML part ${req}`);
  }

  const slide = files.get("ppt/slides/slide1.xml");
  assert.ok(!slide.includes("<a:tbl"), "PPTX must not emit <a:tbl> tables");
  assert.ok(!slide.includes("schemeClr"), "slide1.xml must use explicit srgbClr colors");
  assert.ok(slide.includes("<p:grpSp>"));
  assert.ok(slide.includes("<p:cxnSp>"));
  assert.ok(slide.includes("<a:custGeom>"));
  assert.ok(slide.includes('flipH="1"') || slide.includes('flipV="1"'));

  const seenIds = new Set();
  for (const m of slide.matchAll(/<p:cNvPr id="(\d+)"/g)) {
    const id = Number(m[1]);
    assert.ok(id >= 1);
    assert.ok(!seenIds.has(id), `duplicate cNvPr id ${id}`);
    seenIds.add(id);
  }
  for (const m of slide.matchAll(/ (?:x|y|cx|cy)="(-?\d+)"/g)) {
    const val = Number(m[1]);
    assert.ok(val >= 0 && val <= 45720000, `EMU out of bounds: ${val}`);
  }
});
