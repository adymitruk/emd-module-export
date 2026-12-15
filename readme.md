# Export & Clipboard (`modules/export`)

Exports the active Event Model Diagram (including 2-slice split-gear **PRO** processor units merged at the seam with `RMO TODO -> PRO -> COM -> EVT` flows) to external diagramming and whiteboarding tools or copies it directly to the system clipboard in the target tool's native paste format.

## Supported Targets

| Target | Clipboard Format (`Ctrl+V` / `Cmd+V`) | Downloadable File |
| --- | --- | --- |
| **Lucidchart** | `text/html` native `<span data-lucid-type="application/vnd.lucid.chart.objects">` + Mermaid plain-text fallback | `.lucid` Standard Import ZIP (`document.json`), `.drawio` XML |
| **Google Drawings / Docs / Slides** | `image/png` rendered from vector SVG | `.pptx` (editable native vectors via Google Slides → Drawings), `.svg`, `.png` |
| **Miro** | Slice × Band TSV (`text/plain`) + HTML `<table>` (`text/html`) for Sticky Notes / Table paste, plus `image/png` | `.csv` card inventory, `.svg` |
| **draw.io (diagrams.net)** | `<mxGraphModel>` XML (`text/plain`) | `.drawio` |
| **Excalidraw** | `{"type":"excalidraw/clipboard",...}` JSON (`text/plain`) | `.excalidraw` |
| **Mermaid** | `flowchart LR` markdown (`text/plain`) | `.mmd` |
| **Vector SVG** | `<svg>` markup (`text/plain`) | `.svg` |

## Browser API

Exposes `window.emdExport` and `emdExportFormat` runtime helpers, and registers with `window.emdModules` under id `"export"`.

## Tests

```bash
node --test modules/export/test.mjs
```
