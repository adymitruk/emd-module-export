(function () {
  "use strict";
  const host = window.emdModules;
  if (!host) return;

  const base = new URL("./", document.currentScript.src);
  const deps = ["model.js", "exporters.js"];

  const EXPORT_SVG =
    '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">' +
    '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M8.5 4.5H5a2 2 0 0 0-2 2v8.5a2 2 0 0 0 2 2h8.5a2 2 0 0 0 2-2V11.5M10.5 9.5L16.5 3.5M12 3.5h4.5V8"/>' +
    "</svg>";

  let session = null;

  function loadDeps(i, done) {
    if (i >= deps.length) {
      done();
      return;
    }
    const script = document.createElement("script");
    script.src = new URL(deps[i], base).href;
    script.onload = () => loadDeps(i + 1, done);
    script.onerror = () => console.error("[export] failed to load", deps[i]);
    document.head.appendChild(script);
  }

  function slug(title) {
    return (
      String(title || "event-model")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "event-model"
    );
  }

  function currentModel() {
    const root = document.querySelector("main.emd");
    return window.emdExportModel.extractModel(root);
  }

  function showToast(msg) {
    if (window.emdSettings && typeof window.emdSettings.showToast === "function") {
      window.emdSettings.showToast(msg);
      return;
    }
    let toast = document.getElementById("emd-export-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "emd-export-toast";
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add("is-visible");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove("is-visible"), 2600);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function writeMultiMimeClipboard(mimes) {
    if (navigator.clipboard && typeof ClipboardItem !== "undefined" && typeof navigator.clipboard.write === "function") {
      const itemMap = {};
      for (const [mime, val] of Object.entries(mimes)) {
        itemMap[mime] = val instanceof Blob ? val : new Blob([val], { type: mime });
      }
      await navigator.clipboard.write([new ClipboardItem(itemMap)]);
      return;
    }
    const fallback = mimes["text/plain"] || mimes["text/html"] || "";
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(String(fallback));
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = String(fallback);
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }

  function svgToPngBlob(svgStr) {
    return new Promise((resolve, reject) => {
      const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        const scale = 2;
        const w = Math.max(1, img.naturalWidth || 1200);
        const h = Math.max(1, img.naturalHeight || 800);
        const canvas = document.createElement("canvas");
        canvas.width = w * scale;
        canvas.height = h * scale;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        canvas.toBlob(
          (pngBlob) => {
            if (pngBlob) resolve(pngBlob);
            else reject(new Error("Canvas toBlob returned null"));
          },
          "image/png"
        );
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  async function runExportAction(action) {
    const exp = window.emdExporters;
    const model = currentModel();
    const baseName = slug(model.title);

    switch (action) {
      case "copy-lucid": {
        const html = exp.toLucidClipboardHtml(model);
        const fallback = exp.toMermaid(model);
        await writeMultiMimeClipboard({ "text/html": html, "text/plain": fallback });
        showToast("Copied for Lucidchart — press Ctrl+V on Lucidchart canvas");
        break;
      }
      case "dl-lucid": {
        const bytes = exp.toLucidZip(model);
        downloadBlob(new Blob([bytes], { type: "application/zip" }), `${baseName}.lucid`);
        showToast(`Downloaded ${baseName}.lucid`);
        break;
      }
      case "dl-pptx": {
        const bytes = exp.toPptxZip(model);
        downloadBlob(
          new Blob([bytes], {
            type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          }),
          `${baseName}.pptx`
        );
        showToast(
          "Exported .pptx — open in Google Slides and copy/paste into Google Drawings for editable native shapes."
        );
        break;
      }
      case "copy-gdraw-png": {
        const svg = exp.toSvg(model);
        const png = await svgToPngBlob(svg);
        await writeMultiMimeClipboard({ "image/png": png });
        showToast("Copied PNG image — paste into Google Drawings / Docs / Slides");
        break;
      }
      case "dl-png": {
        const png = await svgToPngBlob(exp.toSvg(model));
        downloadBlob(png, `${baseName}.png`);
        showToast(`Downloaded ${baseName}.png`);
        break;
      }
      case "copy-miro-stickies": {
        const tsv = exp.toMiroTsv(model);
        const html = exp.toMiroClipboardHtml(model);
        await writeMultiMimeClipboard({ "text/plain": tsv, "text/html": html });
        showToast("Copied Miro grid — Ctrl+V on Miro board to create Sticky Notes or Table");
        break;
      }
      case "dl-miro-csv": {
        const csv = exp.toMiroCsv(model);
        downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${baseName}-miro.csv`);
        showToast(`Downloaded ${baseName}-miro.csv`);
        break;
      }
      case "copy-drawio": {
        const xml = exp.toDrawioXml(model);
        await writeMultiMimeClipboard({ "text/plain": xml });
        showToast("Copied draw.io XML — paste into draw.io / Extras > Edit Diagram");
        break;
      }
      case "dl-drawio": {
        const xml = exp.toDrawioXml(model);
        downloadBlob(new Blob([xml], { type: "application/xml;charset=utf-8" }), `${baseName}.drawio`);
        showToast(`Downloaded ${baseName}.drawio`);
        break;
      }
      case "copy-excalidraw": {
        const json = exp.toExcalidrawClipboardJson(model);
        await writeMultiMimeClipboard({ "text/plain": json });
        showToast("Copied Excalidraw JSON — press Ctrl+V on excalidraw.com");
        break;
      }
      case "dl-excalidraw": {
        const json = exp.toExcalidrawFileJson(model);
        downloadBlob(new Blob([json], { type: "application/json" }), `${baseName}.excalidraw`);
        showToast(`Downloaded ${baseName}.excalidraw`);
        break;
      }
      case "copy-mermaid": {
        const mmd = exp.toMermaid(model);
        await writeMultiMimeClipboard({ "text/plain": mmd });
        showToast("Copied Mermaid diagram — paste into Lucidchart Diagram-as-Code or Miro");
        break;
      }
      case "dl-mermaid": {
        const mmd = exp.toMermaid(model);
        downloadBlob(new Blob([mmd], { type: "text/markdown;charset=utf-8" }), `${baseName}.mmd`);
        showToast(`Downloaded ${baseName}.mmd`);
        break;
      }
      case "copy-svg": {
        const svg = exp.toSvg(model);
        await writeMultiMimeClipboard({ "text/plain": svg });
        showToast("Copied SVG markup to clipboard");
        break;
      }
      case "dl-svg": {
        const svg = exp.toSvg(model);
        downloadBlob(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), `${baseName}.svg`);
        showToast(`Downloaded ${baseName}.svg`);
        break;
      }
      default:
        break;
    }
  }

  function injectStyles() {
    if (document.getElementById("emd-export-styles")) return;
    const style = document.createElement("style");
    style.id = "emd-export-styles";
    style.textContent = [
      ".emd-export-pop { position: fixed; top: 44px; left: 10px; z-index: 46; width: 22rem; max-width: calc(100vw - 20px); max-height: calc(100vh - 60px); overflow-y: auto; }",
      ".emd-export-pop h2 { margin: 0 0 0.45rem; font-size: 0.95rem; }",
      ".emd-export-sub { margin: 0 0 0.65rem; font-size: 0.76rem; color: #555; }",
      ".emd-export-list { display: flex; flex-direction: column; gap: 0.45rem; }",
      ".emd-export-row { padding: 0.5rem; border: 1px solid #e2e8f0; border-radius: 6px; background: #f8fafc; display: flex; flex-direction: column; gap: 0.35rem; }",
      ".emd-export-row-head { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; }",
      ".emd-export-row-title { font-size: 0.82rem; font-weight: 700; }",
      ".emd-export-row-hint { font-size: 0.72rem; color: #64748b; }",
      ".emd-export-btns { display: flex; flex-wrap: wrap; gap: 0.35rem; }",
      ".emd-export-btns button { padding: 0.25rem 0.55rem; font: 600 0.74rem/1.25 system-ui, sans-serif; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff; color: #1e293b; cursor: pointer; }",
      ".emd-export-btns button:hover { background: #eff6ff; border-color: #3b82f6; color: #1d4ed8; }",
      ".emd-export-btns button.is-primary { background: #2563eb; border-color: #2563eb; color: #fff; }",
      ".emd-export-btns button.is-primary:hover { background: #1d4ed8; }",
      "#emd-export-toast { position: fixed; right: 14px; top: 48px; z-index: 90; padding: 0.45rem 0.75rem; border-radius: 6px; border: 1px solid #8dcea4; background: #d8f3df; color: #14532d; font: 600 0.8rem/1.3 system-ui, sans-serif; box-shadow: 0 4px 14px rgba(0,0,0,0.14); opacity: 0; pointer-events: none; transition: opacity 0.16s ease; }",
      "#emd-export-toast.is-visible { opacity: 1; }",
      ':root[data-theme-resolved="dark"] .emd-export-sub { color: #94a3b8; }',
      ':root[data-theme-resolved="dark"] .emd-export-row { background: #1e2738; border-color: #334155; }',
      ':root[data-theme-resolved="dark"] .emd-export-row-hint { color: #94a3b8; }',
      ':root[data-theme-resolved="dark"] .emd-export-btns button { background: #0f172a; border-color: #475569; color: #e2e8f0; }',
      ':root[data-theme-resolved="dark"] .emd-export-btns button:hover { background: #1e3a5f; border-color: #60a5fa; color: #fff; }',
      ':root[data-theme-resolved="dark"] .emd-export-btns button.is-primary { background: #2563eb; border-color: #3b82f6; color: #fff; }',
      ':root[data-theme-resolved="dark"] #emd-export-toast { background: #193829; border-color: #2f6b4e; color: #bbf7d0; }',
    ].join("\n");
    document.head.appendChild(style);
  }

  function ensureUi() {
    if (!session || session.uninstalled) return;
    const tools =
      (window.emdSettings && window.emdSettings.getHeaderTools && window.emdSettings.getHeaderTools()) ||
      document.querySelector(".emd-header-tools") ||
      document.querySelector(".emd-corner-tools");
    if (!tools) return;

    let btn = document.getElementById("emd-export-btn");
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.id = "emd-export-btn";
      btn.className = "emd-corner-btn";
      const tip = "Export & copy (Lucidchart, Google Drawings, Miro…)";
      btn.title = tip;
      btn.setAttribute("data-tooltip", tip);
      btn.setAttribute("aria-label", tip);
      btn.innerHTML = EXPORT_SVG;
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-controls", "emd-export-pop");
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const pop = document.getElementById("emd-export-pop");
        if (!pop) return;
        const nextOpen = !pop.classList.contains("is-open");
        document.querySelectorAll(".emd-popover.is-open").forEach((el) => {
          if (el !== pop) el.classList.remove("is-open");
        });
        document.querySelectorAll("[aria-expanded='true']").forEach((b) => {
          if (b !== btn) b.setAttribute("aria-expanded", "false");
        });
        pop.classList.toggle("is-open", nextOpen);
        btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
        if (nextOpen && window.emdSettings && window.emdSettings.setHeaderOpen) {
          window.emdSettings.setHeaderOpen(true);
        }
        window.dispatchEvent(new Event("emd:dialog-change"));
      });
      tools.appendChild(btn);
    }

    let pop = document.getElementById("emd-export-pop");
    if (!pop) {
      pop = document.createElement("div");
      pop.id = "emd-export-pop";
      pop.className = "emd-popover emd-export-pop";
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", "Export and Clipboard Formats");
      pop.innerHTML = [
        "<h2>Export &amp; Clipboard</h2>",
        '<p class="emd-export-sub">Copy native paste data directly to your clipboard or download files.</p>',
        '<div class="emd-export-list">',
        '  <div class="emd-export-row">',
        '    <div class="emd-export-row-head"><span class="emd-export-row-title">Lucidchart</span><span class="emd-export-row-hint">Native shapes &amp; lines (Ctrl+V)</span></div>',
        '    <div class="emd-export-btns">',
        '      <button type="button" class="is-primary" data-emd-export="copy-lucid">Copy for Lucidchart</button>',
        '      <button type="button" data-emd-export="dl-lucid">.lucid</button>',
        '      <button type="button" data-emd-export="dl-drawio">.drawio</button>',
        "    </div>",
        "  </div>",
        '  <div class="emd-export-row">',
        '    <div class="emd-export-row-head"><span class="emd-export-row-title">Google Drawings / Slides</span><span class="emd-export-row-hint">Editable vector .pptx (Slides → Drawings)</span></div>',
        '    <div class="emd-export-btns">',
        '      <button type="button" class="is-primary" data-emd-export="dl-pptx">Google Drawings / Slides (.pptx)</button>',
        '      <button type="button" data-emd-export="copy-gdraw-png">Copy Image</button>',
        '      <button type="button" data-emd-export="dl-svg">.svg</button>',
        '      <button type="button" data-emd-export="dl-png">.png</button>',
        "    </div>",
        "  </div>",
        '  <div class="emd-export-row">',
        '    <div class="emd-export-row-head"><span class="emd-export-row-title">Miro</span><span class="emd-export-row-hint">Paste as Sticky Notes / Table</span></div>',
        '    <div class="emd-export-btns">',
        '      <button type="button" class="is-primary" data-emd-export="copy-miro-stickies">Copy Stickies / Table</button>',
        '      <button type="button" data-emd-export="copy-gdraw-png">Copy Image</button>',
        '      <button type="button" data-emd-export="dl-miro-csv">.csv</button>',
        "    </div>",
        "  </div>",
        '  <div class="emd-export-row">',
        '    <div class="emd-export-row-head"><span class="emd-export-row-title">draw.io / diagrams.net</span><span class="emd-export-row-hint">mxGraph XML</span></div>',
        '    <div class="emd-export-btns">',
        '      <button type="button" class="is-primary" data-emd-export="copy-drawio">Copy XML</button>',
        '      <button type="button" data-emd-export="dl-drawio">.drawio</button>',
        "    </div>",
        "  </div>",
        '  <div class="emd-export-row">',
        '    <div class="emd-export-row-head"><span class="emd-export-row-title">Excalidraw</span><span class="emd-export-row-hint">excalidraw/clipboard JSON</span></div>',
        '    <div class="emd-export-btns">',
        '      <button type="button" class="is-primary" data-emd-export="copy-excalidraw">Copy Excalidraw</button>',
        '      <button type="button" data-emd-export="dl-excalidraw">.excalidraw</button>',
        "    </div>",
        "  </div>",
        '  <div class="emd-export-row">',
        '    <div class="emd-export-row-head"><span class="emd-export-row-title">Mermaid &amp; Vector SVG</span><span class="emd-export-row-hint">Diagram-as-code &amp; vector</span></div>',
        '    <div class="emd-export-btns">',
        '      <button type="button" data-emd-export="copy-mermaid">Copy Mermaid</button>',
        '      <button type="button" data-emd-export="dl-mermaid">.mmd</button>',
        '      <button type="button" data-emd-export="copy-svg">Copy SVG</button>',
        "    </div>",
        "  </div>",
        "</div>",
      ].join("");

      pop.addEventListener("click", (e) => {
        e.stopPropagation();
        const actBtn = e.target.closest("[data-emd-export]");
        if (!actBtn) return;
        runExportAction(actBtn.dataset.emdExport).catch((err) => {
          console.error("[export]", err);
          showToast("Export failed: " + (err && err.message ? err.message : String(err)));
        });
      });

      document.body.appendChild(pop);
    }
  }

  function closePop() {
    const pop = document.getElementById("emd-export-pop");
    const btn = document.getElementById("emd-export-btn");
    const wasOpen = !!(pop && pop.classList.contains("is-open"));
    if (pop) pop.classList.remove("is-open");
    if (btn) btn.setAttribute("aria-expanded", "false");
    if (wasOpen) window.dispatchEvent(new Event("emd:dialog-change"));
  }

  function install() {
    injectStyles();
    const ac = new AbortController();
    session = { ac, uninstalled: false };
    ensureUi();

    document.addEventListener("click", () => closePop(), { signal: ac.signal });
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") closePop();
      },
      { signal: ac.signal }
    );
    window.addEventListener("emd:settings-mounted", () => ensureUi(), { signal: ac.signal });

    window.emdExport = {
      extractModel: currentModel,
      toLucidClipboardHtml: () => window.emdExporters.toLucidClipboardHtml(currentModel()),
      toLucidZip: () => window.emdExporters.toLucidZip(currentModel()),
      toDrawioXml: () => window.emdExporters.toDrawioXml(currentModel()),
      toExcalidrawClipboardJson: () => window.emdExporters.toExcalidrawClipboardJson(currentModel()),
      toMiroTsv: () => window.emdExporters.toMiroTsv(currentModel()),
      toMiroCsv: () => window.emdExporters.toMiroCsv(currentModel()),
      toMermaid: () => window.emdExporters.toMermaid(currentModel()),
      toSvg: () => window.emdExporters.toSvg(currentModel()),
      run: runExportAction,
    };
  }

  function uninstall() {
    if (!session) return;
    session.uninstalled = true;
    session.ac.abort();
    const btn = document.getElementById("emd-export-btn");
    const pop = document.getElementById("emd-export-pop");
    if (btn) btn.remove();
    if (pop) pop.remove();
    session = null;
  }

  loadDeps(0, () => {
    host.register({
      id: "export",
      install,
      uninstall,
    });
  });
})();
