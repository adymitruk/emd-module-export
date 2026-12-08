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
  assert.equal(model.slices.length, 53);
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
