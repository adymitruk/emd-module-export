(function (rootScope, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (rootScope) {
    rootScope.emdExporters = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function escXml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function escHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function hex8(hex) {
    const clean = String(hex || "#ffffff").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toLowerCase() + "ff";
    if (/^#[0-9a-fA-F]{8}$/.test(clean)) return clean.toLowerCase();
    return "#ffffffff";
  }

  function csvCell(v) {
    const s = String(v == null ? "" : v);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(str);
    }
    return Uint8Array.from(Buffer.from(str, "utf8"));
  }

  // Standard IEEE 802.3 CRC-32 for uncompressed ZIP archives
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZip(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = encodeUtf8(entry.name);
      const dataBytes =
        entry.data instanceof Uint8Array ? entry.data : encodeUtf8(String(entry.data || ""));
      const crc = crc32(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0, true);
      lv.setUint16(8, 0, true); // store (method 0)
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x4821, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x4821, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    }

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const p of localParts) {
      out.set(p, pos);
      pos += p.length;
    }
    for (const p of centralParts) {
      out.set(p, pos);
      pos += p.length;
    }
    out.set(eocd, pos);
    return out;
  }

  function lucidTextSpec(text, bold, fontSize) {
    const t = String(text || "");
    const m = [];
    if (bold) m.push({ s: 0, n: "b", v: true, e: t.length });
    m.push({ s: 0, n: "c", v: "#111111ff", e: t.length });
    m.push({ s: 0, n: "s", v: fontSize || 16, e: t.length });
    m.push({ s: 0, n: "p", v: 1.2 });
    return { t, m };
  }

  function lucidProcessBlock(id, x, y, w, h, fill, stroke, text, opts) {
    const o = opts || {};
    return {
      id,
      IsBlock: true,
      Action: {
        Action: "CreateBlock",
        Class: "ProcessBlock",
        Properties: {
          BG: 0,
          DisabledFeatures: [],
          Hidden: 0,
          Opacity: 100,
          Restrictions: {},
          RuleList: [],
          ZOrder: o.z || 10,
          BoundingBox: { x, y, w, h },
          DataSyncStateIconPosition: null,
          FillColor: hex8(fill),
          FlipX: false,
          FlipY: false,
          GutterPadding: 5,
          IgnoreTheme: {},
          ImageFillProps: false,
          InsetMargin: 10,
          LineColor: hex8(stroke),
          LineWidth: o.lineWidth != null ? o.lineWidth : 2,
          NoteHint: "",
          Rotation: 0,
          Rounding: o.rounding != null ? o.rounding : 8,
          StrokeStyle: o.strokeStyle || "solid",
          TextAlign: o.align || "left",
          TRotation: 0,
          TextVAlign: o.valign || "middle",
          TextWrap: "fit",
          TraitsKeySourceCache: [],
          TraitsLucidFieldToSourceCache: [],
          DefaultTextStyle: o.bold ? { bold: true } : {},
          Text: lucidTextSpec(text, !!o.bold, o.fontSize || 16),
        },
      },
    };
  }

  function lucidBrowserBlock(id, x, y, w, h, title, bodyText, z) {
    return {
      id,
      IsBlock: true,
      Action: {
        Action: "CreateBlock",
        Class: "UI2BrowserBlock",
        Properties: {
          BG: 0,
          DisabledFeatures: [],
          Hidden: 0,
          Opacity: 100,
          Restrictions: {},
          RuleList: [],
          ZOrder: z || 10,
          BoundingBox: { x, y, w, h },
          DataSyncStateIconPosition: null,
          FillColor: "#ffffffff",
          FlipX: false,
          FlipY: false,
          GutterPadding: 5,
          IgnoreTheme: {},
          ImageFillProps: false,
          InsetMargin: 0,
          LineColor: "#475569ff",
          LineWidth: 2,
          NoteHint: "",
          Rotation: 0,
          Rounding: 10,
          StrokeStyle: "solid",
          TextAlign: "left",
          TRotation: 0,
          TextVAlign: "top",
          TextWrap: "fit",
          TraitsKeySourceCache: [],
          TraitsLucidFieldToSourceCache: [],
          DefaultTextStyle: {},
          ContainedItemIds: [],
          Title: { t: title, m: [{ s: 0, n: "s", v: 18, e: title.length }, { s: 0, n: "p", v: 1.2 }] },
          URL: { t: "", m: [] },
          Text: lucidTextSpec(bodyText, false, 15),
        },
      },
    };
  }

  function toLucidClipboardHtml(model) {
    const objects = [];
    const copiedIds = [];
    const cardAnchor = new Map();
    let z = 1;

    // Workflow header blocks
    for (const w of model.workflows) {
      const id = `emd.${w.id}`;
      objects.push(
        lucidProcessBlock(id, w.x, w.y, w.w, w.h, "#eff6ffff", "#2563ebff", w.goal, {
          z: z++,
          bold: true,
          align: "left",
          valign: "middle",
          fontSize: 16,
        })
      );
      copiedIds.push(id);
    }

    // Swimlane labels
    for (const lane of model.lanes) {
      const id = `emd.${lane.id}`;
      objects.push(
        lucidProcessBlock(id, lane.x, lane.y, lane.w, 42, "#f8fafcff", "#cbd5e1ff", lane.name, {
          z: z++,
          bold: true,
          align: "center",
          valign: "middle",
          fontSize: 15,
        })
      );
      copiedIds.push(id);
    }

    // Cards
    for (const c of model.cards) {
      const safeId = `emd.card.${c.id.replace(/[^A-Za-z0-9_.-]/g, "_")}`;
      const bodyStr = (c.bodyLines || []).join("\n");
      if (c.kind === "scr") {
        objects.push(lucidBrowserBlock(safeId, c.x, c.y, c.w, c.h, c.title, bodyStr, z++));
        copiedIds.push(safeId);
        cardAnchor.set(c.id, {
          topId: safeId,
          botId: safeId,
          topBox: { x: c.x, y: c.y, w: c.w, h: c.h },
          botBox: { x: c.x, y: c.y, w: c.w, h: c.h },
        });
      } else if (c.kind === "pro" && !c.hasBody) {
        objects.push(
          lucidProcessBlock(safeId, c.x, c.y, c.w, c.h, c.fill, c.stroke, c.title, {
            z: z++,
            bold: true,
            align: "center",
            valign: "middle",
            rounding: 999,
            fontSize: 16,
          })
        );
        copiedIds.push(safeId);
        cardAnchor.set(c.id, {
          topId: safeId,
          botId: safeId,
          topBox: { x: c.x, y: c.y, w: c.w, h: c.h },
          botBox: { x: c.x, y: c.y, w: c.w, h: c.h },
        });
      } else if (!c.hasBody) {
        objects.push(
          lucidProcessBlock(safeId, c.x, c.y, c.w, c.h, c.hdrFill, c.stroke, c.title, {
            z: z++,
            bold: true,
            align: "left",
            valign: "middle",
            fontSize: 16,
          })
        );
        copiedIds.push(safeId);
        cardAnchor.set(c.id, {
          topId: safeId,
          botId: safeId,
          topBox: { x: c.x, y: c.y, w: c.w, h: c.h },
          botBox: { x: c.x, y: c.y, w: c.w, h: c.h },
        });
      } else {
        const hdrId = `${safeId}.hdr`;
        const bodyId = `${safeId}.body`;
        const bodyH = Math.max(40, c.h - c.hdrH);
        objects.push(
          lucidProcessBlock(hdrId, c.x, c.y, c.w, c.hdrH, c.hdrFill, c.stroke, c.title, {
            z: z++,
            bold: true,
            align: "left",
            valign: "middle",
            fontSize: 16,
          })
        );
        objects.push(
          lucidProcessBlock(bodyId, c.x, c.y + c.hdrH, c.w, bodyH, c.fill, c.stroke, bodyStr, {
            z: z++,
            bold: false,
            align: "left",
            valign: "top",
            fontSize: 14,
          })
        );
        copiedIds.push(hdrId, bodyId);
        cardAnchor.set(c.id, {
          topId: hdrId,
          botId: bodyId,
          topBox: { x: c.x, y: c.y, w: c.w, h: c.hdrH },
          botBox: { x: c.x, y: c.y + c.hdrH, w: c.w, h: bodyH },
        });
      }
    }

    // MAP sticky notes
    for (const m of model.maps) {
      const id = `emd.${m.id}`;
      objects.push(
        lucidProcessBlock(id, m.x, m.y, m.w, m.h, "#fff6b8ff", "#ca8a04ff", m.text, {
          z: z++,
          bold: false,
          align: "left",
          valign: "middle",
          fontSize: 14,
        })
      );
      copiedIds.push(id);
    }

    // Elbow connector lines
    for (const f of model.flows) {
      const src = cardAnchor.get(f.fromId);
      const dst = cardAnchor.get(f.toId);
      if (!src || !dst) continue;
      const upFlow = dst.topBox.y < src.botBox.y;
      const sx = src.botBox.x + src.botBox.w / 2;
      const sy = upFlow ? src.topBox.y : src.botBox.y + src.botBox.h;
      const tx = dst.topBox.x + dst.topBox.w / 2;
      const ty = upFlow ? dst.botBox.y + dst.botBox.h : dst.topBox.y;
      const lineId = `emd.line.${f.id}`;
      objects.push({
        id: lineId,
        IsLine: true,
        Action: {
          Action: "CreateLine",
          Properties: {
            BG: 0,
            DisabledFeatures: [],
            Hidden: 0,
            Opacity: 100,
            Restrictions: {},
            RuleList: [],
            ZOrder: z++,
            AutoLink: false,
            AutoRoute: false,
            BezierJoints: [],
            BoundingBox: { x: 0, y: 0, w: 1, h: 1 },
            ControlPoints: {},
            DoubleLine: false,
            Endpoint1: {
              x: sx,
              y: sy,
              Style: "None",
              Block: upFlow ? src.topId : src.botId,
              Inside: false,
              AutoLink: false,
              LinkX: 0.5,
              LinkY: upFlow ? 0 : 1,
              Padding: null,
              Line: null,
              LineP: null,
              AutoAdjust: false,
            },
            Endpoint2: {
              x: tx,
              y: ty,
              Style: "Arrow",
              Block: upFlow ? dst.botId : dst.topId,
              Inside: false,
              AutoLink: false,
              LinkX: 0.5,
              LinkY: upFlow ? 1 : 0,
              Padding: null,
              Line: null,
              LineP: null,
            },
            IgnoreTheme: {},
            Inset: 0,
            Joints: [],
            LineColor: "#1f2937ff",
            LineJumps: true,
            LineStylePresetId: "ls_presetLineStyle1",
            LineWidth: 2,
            LineOffsets: [0],
            Shape: "elbow",
            Rounding: null,
            StrokeStyle: "solid",
            TextAreas: f.label
              ? { IsFullPropSettings: true, Areas: [{ Text: lucidTextSpec(f.label, false, 13) }] }
              : { IsFullPropSettings: true },
            TraitsKeySourceCache: [],
            TraitsLucidFieldToSourceCache: [],
            LineTextWrap: "wrap",
            TextAlign: "center",
          },
        },
        AdditionalData: {},
      });
      copiedIds.push(lineId);
    }

    const payload = {
      Objects: objects,
      Base: { x: model.bounds.w / 2, y: model.bounds.h / 2 },
      Page: "0_0",
      Elements: {},
      Pages: {},
      Size: { w: model.bounds.w, h: model.bounds.h },
      Plugins: ["/js/plugins/v2/flowchart.js", "/js/plugins/v2/ui2.js"],
      Document: "emd-export",
      Panel: "",
      PanelOffset: { x: 0, y: 0 },
      BCUVersion: 164,
      CopiedItemIds: copiedIds,
    };

    return `<span data-lucid-type="application/vnd.lucid.chart.objects" data-lucid-content="${escHtml(JSON.stringify(payload))}"> </span>`;
  }

  function toLucidStandardJson(model) {
    const shapes = [];
    const lines = [];

    for (const w of model.workflows) {
      shapes.push({
        id: w.id,
        type: "rectangle",
        text: w.goal,
        boundingBox: { x: w.x, y: w.y, w: w.w, h: w.h },
        style: {
          fill: { type: "color", color: "#eff6ff" },
          stroke: { color: "#2563eb", width: 2, style: "solid" },
        },
      });
    }

    for (const lane of model.lanes) {
      shapes.push({
        id: lane.id,
        type: "rectangle",
        text: lane.name,
        boundingBox: { x: lane.x, y: lane.y, w: lane.w, h: 42 },
        style: {
          fill: { type: "color", color: "#f8fafc" },
          stroke: { color: "#cbd5e1", width: 1, style: "solid" },
        },
      });
    }

    for (const c of model.cards) {
      const bodyStr = (c.bodyLines || []).join("\n");
      shapes.push({
        id: c.id,
        type: c.kind === "pro" && !c.hasBody ? "oval" : "rectangle",
        text: bodyStr ? `${c.title}\n---\n${bodyStr}` : c.title,
        boundingBox: { x: c.x, y: c.y, w: c.w, h: c.h },
        style: {
          fill: { type: "color", color: c.fill },
          stroke: { color: c.stroke, width: 2, style: "solid" },
        },
      });
    }

    for (const m of model.maps) {
      shapes.push({
        id: m.id,
        type: "rectangle",
        text: m.text,
        boundingBox: { x: m.x, y: m.y, w: m.w, h: m.h },
        style: {
          fill: { type: "color", color: "#fff6b8" },
          stroke: { color: "#ca8a04", width: 1, style: "solid" },
        },
      });
    }

    const cardMap = new Map(model.cards.map((c) => [c.id, c]));
    for (const f of model.flows) {
      const src = cardMap.get(f.fromId);
      const dst = cardMap.get(f.toId);
      if (!src || !dst) continue;
      const upFlow = dst.y < src.y;
      const line = {
        id: f.id,
        endpoint1: { shapeId: src.id, connection: upFlow ? "top" : "bottom" },
        endpoint2: { shapeId: dst.id, connection: upFlow ? "bottom" : "top" },
        style: {
          stroke: { color: "#1f2937", width: 2 },
          lineStyle: "orthogonal",
          endArrow: "triangle",
        },
      };
      if (f.label) {
        line.text = [{ text: f.label, position: 0.5, side: "middle" }];
      }
      lines.push(line);
    }

    return JSON.stringify(
      {
        title: model.title,
        version: 1,
        pages: [
          {
            id: "page_1",
            title: model.title,
            settings: { size: { type: "letter", format: "landscape" } },
            shapes,
            lines,
          },
        ],
      },
      null,
      2
    );
  }

  function toLucidZip(model) {
    return buildZip([{ name: "document.json", data: toLucidStandardJson(model) }]);
  }

  function toDrawioXml(model) {
    const cells = [];
    let nextId = 2;
    const idOf = new Map();

    for (const w of model.workflows) {
      const cid = `w${nextId++}`;
      cells.push(
        `        <mxCell id="${cid}" value="${escXml(w.goal)}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#eff6ff;strokeColor=#2563eb;fontStyle=1;fontColor=#1d4ed8;" vertex="1" parent="1">\n          <mxGeometry x="${w.x}" y="${w.y}" width="${w.w}" height="${w.h}" as="geometry"/>\n        </mxCell>`
      );
    }

    for (const lane of model.lanes) {
      const cid = `l${nextId++}`;
      cells.push(
        `        <mxCell id="${cid}" value="${escXml(lane.name)}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#f8fafc;strokeColor=#cbd5e1;fontStyle=1;fontColor=#1f2937;" vertex="1" parent="1">\n          <mxGeometry x="${lane.x}" y="${lane.y}" width="${lane.w}" height="40" as="geometry"/>\n        </mxCell>`
      );
    }

    for (const c of model.cards) {
      const cid = `c${nextId++}`;
      idOf.set(c.id, cid);
      const bodyStr = (c.bodyLines || []).map(escHtml).join("<br/>");
      const label = bodyStr ? `<b>${escHtml(c.title)}</b><hr/>${bodyStr}` : `<b>${escHtml(c.title)}</b>`;
      const shapeStyle = c.kind === "pro" && !c.hasBody ? "ellipse;" : "rounded=1;";
      cells.push(
        `        <mxCell id="${cid}" value="${escXml(label)}" style="${shapeStyle}whiteSpace=wrap;html=1;align=left;verticalAlign=top;spacing=6;fillColor=${c.fill};strokeColor=${c.stroke};fontColor=#111827;" vertex="1" parent="1">\n          <mxGeometry x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" as="geometry"/>\n        </mxCell>`
      );
    }

    for (const m of model.maps) {
      const cid = `m${nextId++}`;
      cells.push(
        `        <mxCell id="${cid}" value="${escXml(m.text)}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#fff6b8;strokeColor=#ca8a04;fontColor=#111827;" vertex="1" parent="1">\n          <mxGeometry x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" as="geometry"/>\n        </mxCell>`
      );
    }

    for (const f of model.flows) {
      const src = idOf.get(f.fromId);
      const dst = idOf.get(f.toId);
      if (!src || !dst) continue;
      const eid = `e${nextId++}`;
      cells.push(
        `        <mxCell id="${eid}" value="${escXml(f.label)}" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#1f2937;endArrow=classic;" edge="1" parent="1" source="${src}" target="${dst}">\n          <mxGeometry relative="1" as="geometry"/>\n        </mxCell>`
      );
    }

    return [
      `<mxfile host="app.diagrams.net" modified="2026-12-08T00:00:00.000Z" agent="event-model-diagram-maker" version="24.0.0">`,
      `  <diagram name="${escXml(model.title)}" id="emd-page-1">`,
      `    <mxGraphModel dx="1400" dy="900" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" pageScale="1" math="0" shadow="0">`,
      `      <root>`,
      `        <mxCell id="0"/>`,
      `        <mxCell id="1" parent="0"/>`,
      ...cells,
      `      </root>`,
      `    </mxGraphModel>`,
      `  </diagram>`,
      `</mxfile>`,
    ].join("\n");
  }

  function toExcalidrawClipboardJson(model) {
    const elements = [];
    const cardMap = new Map(model.cards.map((c) => [c.id, c]));
    let seed = 100;

    function pushBox(id, x, y, w, h, bg, stroke, label, opts) {
      const o = opts || {};
      const tid = `${id}-txt`;
      elements.push({
        id,
        type: o.ellipse ? "ellipse" : "rectangle",
        x,
        y,
        width: w,
        height: h,
        angle: 0,
        strokeColor: stroke,
        backgroundColor: bg,
        fillStyle: "solid",
        strokeWidth: 2,
        strokeStyle: "solid",
        roughness: 0,
        opacity: 100,
        groupIds: [],
        roundness: { type: 3 },
        seed: seed++,
        version: 1,
        isDeleted: false,
        boundElements: [{ id: tid, type: "text" }],
      });
      elements.push({
        id: tid,
        type: "text",
        x: x + 8,
        y: y + 8,
        width: Math.max(40, w - 16),
        height: Math.max(20, h - 16),
        angle: 0,
        strokeColor: "#111827",
        backgroundColor: "transparent",
        fillStyle: "solid",
        strokeWidth: 1,
        roughness: 0,
        opacity: 100,
        text: label,
        fontSize: o.fontSize || 13,
        fontFamily: 2,
        textAlign: o.align || "left",
        verticalAlign: o.valign || "top",
        containerId: id,
        originalText: label,
        lineHeight: 1.25,
        seed: seed++,
        version: 1,
        isDeleted: false,
      });
    }

    for (const w of model.workflows) {
      pushBox(w.id, w.x, w.y, w.w, w.h, "#eff6ff", "#2563eb", w.goal, { valign: "middle" });
    }
    for (const l of model.lanes) {
      pushBox(l.id, l.x, l.y, l.w, 40, "#f8fafc", "#cbd5e1", l.name, { align: "center", valign: "middle" });
    }
    for (const c of model.cards) {
      const txt = c.bodyLines && c.bodyLines.length ? `${c.title}\n${c.bodyLines.join("\n")}` : c.title;
      pushBox(c.id, c.x, c.y, c.w, c.h, c.fill, c.stroke, txt, {
        ellipse: c.kind === "pro" && !c.hasBody,
        valign: c.hasBody ? "top" : "middle",
      });
    }
    for (const m of model.maps) {
      pushBox(m.id, m.x, m.y, m.w, m.h, "#fff6b8", "#ca8a04", m.text, { fontSize: 12, valign: "middle" });
    }

    for (const f of model.flows) {
      const src = cardMap.get(f.fromId);
      const dst = cardMap.get(f.toId);
      if (!src || !dst) continue;
      const upFlow = dst.y < src.y;
      const sx = src.x + src.w / 2;
      const sy = upFlow ? src.y : src.y + src.h;
      const tx = dst.x + dst.w / 2;
      const ty = upFlow ? dst.y + dst.h : dst.y;
      const dx = tx - sx;
      const dy = ty - sy;
      elements.push({
        id: f.id,
        type: "arrow",
        x: sx,
        y: sy,
        width: Math.abs(dx) || 1,
        height: Math.abs(dy) || 1,
        angle: 0,
        strokeColor: "#1f2937",
        backgroundColor: "transparent",
        fillStyle: "solid",
        strokeWidth: 2,
        strokeStyle: "solid",
        roughness: 0,
        opacity: 100,
        points: [
          [0, 0],
          [0, Math.round(dy / 2)],
          [Math.round(dx), Math.round(dy / 2)],
          [Math.round(dx), Math.round(dy)],
        ],
        startArrowhead: null,
        endArrowhead: "arrow",
        startBinding: { elementId: src.id, focus: 0, gap: 4 },
        endBinding: { elementId: dst.id, focus: 0, gap: 4 },
        seed: seed++,
        version: 1,
        isDeleted: false,
      });
    }

    return JSON.stringify({ type: "excalidraw/clipboard", elements, files: {} });
  }

  function toExcalidrawFileJson(model) {
    const clip = JSON.parse(toExcalidrawClipboardJson(model));
    return JSON.stringify(
      {
        type: "excalidraw",
        version: 2,
        source: "event-model-diagram-maker",
        elements: clip.elements,
        appState: { viewBackgroundColor: "#ffffff" },
        files: {},
      },
      null,
      2
    );
  }

  function toMiroGridRows(model) {
    const rows = [];
    const header = ["Lane / Slice", ...model.slices.map((s) => `SLC ${s.slc}`)];
    rows.push(header);

    const wflRow = ["WFL"];
    for (const s of model.slices) {
      const w = model.workflows.find((wf) => wf.start === s.slc);
      wflRow.push(w ? w.goal : "");
    }
    rows.push(wflRow);

    for (const lane of model.lanes) {
      const row = [lane.name];
      for (const s of model.slices) {
        const matches = model.cards.filter(
          (c) =>
            c.slc === s.slc &&
            c.band === lane.band &&
            (lane.band === "mba" || c.lane === lane.lane || !c.lane)
        );
        row.push(
          matches
            .map((c) => {
              const prefix = c.kind.toUpperCase();
              const body = c.bodyLines && c.bodyLines.length ? "\n" + c.bodyLines.join("; ") : "";
              return `${prefix}: ${c.title}${body}`;
            })
            .join("\n---\n")
        );
      }
      rows.push(row);
    }
    return rows;
  }

  function toMiroTsv(model) {
    const rows = toMiroGridRows(model);
    return rows
      .map((r) => r.map((cell) => String(cell || "").replace(/\t/g, " ").replace(/\r?\n/g, " · ")).join("\t"))
      .join("\n");
  }

  function toMiroClipboardHtml(model) {
    const rows = toMiroGridRows(model);
    const trs = rows
      .map((r, ri) => {
        const tag = ri === 0 ? "th" : "td";
        return (
          "<tr>" +
          r.map((cell) => `<${tag}>${escHtml(cell).replace(/\n/g, "<br>")}</${tag}>`).join("") +
          "</tr>"
        );
      })
      .join("");
    return `<table><tbody>${trs}</tbody></table>`;
  }

  function toMiroCsv(model) {
    const out = [["Slice", "Band", "Lane", "Type", "Title", "Fields"]];
    for (const c of model.cards) {
      out.push([
        String(c.slc),
        c.band.toUpperCase(),
        c.lane || "",
        c.kind.toUpperCase(),
        c.title,
        (c.bodyLines || []).join(" | "),
      ]);
    }
    return out.map((r) => r.map(csvCell).join(",")).join("\n");
  }

  function toMermaid(model) {
    const lines = [
      "flowchart LR",
      "  classDef scr fill:#ffffff,stroke:#475569,color:#111827,stroke-width:2px;",
      "  classDef com fill:#c5e8f8,stroke:#1f76a8,color:#0c4a6e,stroke-width:2px;",
      "  classDef rmo fill:#d8f3df,stroke:#2b7a4b,color:#14532d,stroke-width:2px;",
      "  classDef evt fill:#ffe0c2,stroke:#b85d19,color:#7c2d12,stroke-width:2px;",
      "  classDef err fill:#f8d0d0,stroke:#b91c1c,color:#7f1d1d,stroke-width:2px;",
      "  classDef pro fill:#ececec,stroke:#525252,color:#111827,stroke-width:2px;",
    ];
    const mmdId = new Map();
    model.cards.forEach((c, idx) => {
      mmdId.set(c.id, `N${idx + 1}`);
    });

    const usedCards = new Set();
    const renderNode = (c) => {
      const nid = mmdId.get(c.id);
      const lbl = `${c.kind.toUpperCase()}: ${c.title}`.replace(/"/g, "'");
      if (c.kind === "pro") return `    ${nid}(("${lbl}")):::pro`;
      return `    ${nid}["${lbl}"]:::${c.kind}`;
    };

    model.workflows.forEach((w, wi) => {
      lines.push(`  subgraph WFL${wi + 1}["${w.goal.replace(/"/g, "'")}"]`);
      lines.push("    direction TB");
      model.cards
        .filter((c) => c.slc >= w.start && c.slc <= w.end)
        .forEach((c) => {
          usedCards.add(c.id);
          lines.push(renderNode(c));
        });
      lines.push("  end");
    });

    model.cards
      .filter((c) => !usedCards.has(c.id))
      .forEach((c) => {
        lines.push("  " + renderNode(c).trim());
      });

    for (const f of model.flows) {
      const s = mmdId.get(f.fromId);
      const t = mmdId.get(f.toId);
      if (!s || !t) continue;
      if (f.label) {
        lines.push(`  ${s} -->|"${f.label.replace(/"/g, "'")}"| ${t}`);
      } else {
        lines.push(`  ${s} --> ${t}`);
      }
    }
    return lines.join("\n");
  }

  function toSvg(model) {
    const W = Math.max(640, model.bounds.w);
    const H = Math.max(360, model.bounds.h);
    const cardMap = new Map(model.cards.map((c) => [c.id, c]));
    const parts = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="font-family:system-ui,-apple-system,sans-serif;background:#ffffff">`,
      `  <defs>`,
      `    <marker id="emd-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">`,
      `      <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#1f2937"/>`,
      `    </marker>`,
      `    <marker id="emd-wfl-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">`,
      `      <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb"/>`,
      `    </marker>`,
      `  </defs>`,
      `  <rect width="${W}" height="${H}" fill="#ffffff"/>`,
    ];

    // Swimlane subtle bands & labels
    for (const lane of model.lanes) {
      parts.push(
        `  <rect x="${lane.rowX}" y="${lane.y}" width="${lane.rowW}" height="${lane.h}" rx="6" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1"/>`
      );
      parts.push(
        `  <rect x="${lane.x}" y="${lane.y}" width="${lane.w}" height="38" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>`
      );
      parts.push(
        `  <text x="${lane.x + lane.w / 2}" y="${lane.y + 23}" text-anchor="middle" font-size="12" font-weight="600" fill="#1e293b">${escXml(lane.name)}</text>`
      );
    }

    // Workflow arrows
    for (const w of model.workflows) {
      parts.push(
        `  <text x="${w.x + 2}" y="${w.y + 16}" font-size="13" font-weight="700" fill="#111827">${escXml(w.goal)}</text>`
      );
      parts.push(
        `  <line x1="${w.x}" y1="${w.y + 30}" x2="${w.x + w.w}" y2="${w.y + 30}" stroke="#2563eb" stroke-width="3" marker-end="url(#emd-wfl-arrow)"/>`
      );
    }

    // Flows behind cards
    for (const f of model.flows) {
      const src = cardMap.get(f.fromId);
      const dst = cardMap.get(f.toId);
      if (!src || !dst) continue;
      let d;
      if (dst.kind === "pro" && dst.hasBody) {
        const sx = Math.round(src.x + src.w / 2);
        const sy = src.y;
        const tx = Math.round(dst.x + dst.w / 2 - 21);
        const ty = dst.y + dst.h + 30;
        d = `M ${sx} ${sy} L ${sx} ${ty} L ${tx} ${ty}`;
      } else if (src.kind === "pro" && src.hasBody) {
        const sx = Math.round(src.x + src.w / 2 + 21);
        const sy = src.y + src.h + 30;
        const tx = Math.round(dst.x + dst.w / 2);
        const ty = dst.y;
        d = `M ${sx} ${sy} L ${tx} ${sy} L ${tx} ${ty}`;
      } else {
        const upFlow = dst.y < src.y;
        const sx = Math.round(src.x + src.w / 2);
        const sy = upFlow ? src.y : src.y + src.h;
        const tx = Math.round(dst.x + dst.w / 2);
        const ty = upFlow ? dst.y + dst.h : dst.y;
        const midY = Math.round((sy + ty) / 2);
        d =
          sx === tx
            ? `M ${sx} ${sy} L ${tx} ${ty}`
            : `M ${sx} ${sy} L ${sx} ${midY} L ${tx} ${midY} L ${tx} ${ty}`;
      }
      parts.push(
        `  <path d="${d}" fill="none" stroke="#1f2937" stroke-width="1.6" marker-end="url(#emd-arrow)"/>`
      );
    }

    // Cards
    for (const c of model.cards) {
      if (c.kind === "pro" && !c.hasBody) {
        const cx = c.x + c.w / 2;
        const cy = c.y + c.h / 2 + 10;
        const gx = Math.round(cx - 24);
        const gy = Math.round(cy - 24);
        parts.push(
          `  <text x="${cx}" y="${c.y + 14}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#111827">${escXml(c.title)}</text>`
        );
        parts.push(
          `  <g transform="translate(${gx},${gy})"><path fill="#334155" fill-rule="evenodd" d="M39.10 20.51 L44.74 20.71 L44.74 27.29 L39.10 27.49 L37.14 32.21 L40.99 36.34 L36.34 40.99 L32.21 37.14 L27.49 39.10 L27.29 44.74 L20.71 44.74 L20.51 39.10 L15.79 37.14 L11.66 40.99 L7.01 36.34 L10.86 32.21 L8.90 27.49 L3.26 27.29 L3.26 20.71 L8.90 20.51 L10.86 15.79 L7.01 11.66 L11.66 7.01 L15.79 10.86 L20.51 8.90 L20.71 3.26 L27.29 3.26 L27.49 8.90 L32.21 10.86 L36.34 7.01 L40.99 11.66 L37.14 15.79 Z M24 17 A7 7 0 1 0 24 31 A7 7 0 1 0 24 17 Z"/><line x1="24" y1="2" x2="24" y2="46" stroke="#ffffff" stroke-opacity="0.45" stroke-width="1"/></g>`
        );
        continue;
      }
      parts.push(
        `  <rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="6" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.5"/>`
      );
      if (c.hasBody) {
        parts.push(
          `  <rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.hdrH}" rx="6" fill="${c.hdrFill}" stroke="${c.stroke}" stroke-width="1.5"/>`
        );
      }
      parts.push(
        `  <text x="${c.x + 10}" y="${c.y + 24}" font-size="12.5" font-weight="700" fill="#111827">${escXml(c.title)}</text>`
      );
      (c.bodyLines || []).forEach((line, li) => {
        const ly = c.y + c.hdrH + 18 + li * 18;
        parts.push(
          `  <text x="${c.x + 10}" y="${ly}" font-size="11.5" fill="#1f2937">${escXml(line)}</text>`
        );
      });
      if (c.kind === "pro" && c.hasBody) {
        const cx = Math.round(c.x + c.w / 2);
        const gx = Math.round(cx - 24);
        const gy = Math.round(c.y + c.h + 6);
        parts.push(
          `  <g transform="translate(${gx},${gy})"><path fill="#334155" fill-rule="evenodd" d="M39.10 20.51 L44.74 20.71 L44.74 27.29 L39.10 27.49 L37.14 32.21 L40.99 36.34 L36.34 40.99 L32.21 37.14 L27.49 39.10 L27.29 44.74 L20.71 44.74 L20.51 39.10 L15.79 37.14 L11.66 40.99 L7.01 36.34 L10.86 32.21 L8.90 27.49 L3.26 27.29 L3.26 20.71 L8.90 20.51 L10.86 15.79 L7.01 11.66 L11.66 7.01 L15.79 10.86 L20.51 8.90 L20.71 3.26 L27.29 3.26 L27.49 8.90 L32.21 10.86 L36.34 7.01 L40.99 11.66 L37.14 15.79 Z M24 17 A7 7 0 1 0 24 31 A7 7 0 1 0 24 17 Z"/><line x1="24" y1="2" x2="24" y2="46" stroke="#ffffff" stroke-opacity="0.45" stroke-width="1"/></g>`
        );
      }
    }

    // MAP sticky notes
    for (const m of model.maps) {
      parts.push(
        `  <rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" rx="4" fill="#fff6b8" stroke="#ca8a04" stroke-width="1.2"/>`
      );
      parts.push(
        `  <text x="${m.x + 8}" y="${m.y + 20}" font-size="11" fill="#713f12">${escXml(m.text)}</text>`
      );
    }

    parts.push("</svg>");
    return parts.join("\n");
  }

  return {
    buildZip,
    toLucidClipboardHtml,
    toLucidStandardJson,
    toLucidZip,
    toDrawioXml,
    toExcalidrawClipboardJson,
    toExcalidrawFileJson,
    toMiroTsv,
    toMiroClipboardHtml,
    toMiroCsv,
    toMermaid,
    toSvg,
  };
});
