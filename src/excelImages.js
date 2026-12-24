import { imagePattern, tag, digest, imageBlob } from "./assets.js";
const rel =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  draw = "http://schemas.openxmlformats.org/drawingml/2006";
const attr = (s, name) =>
  s?.match(new RegExp("(?:^|\\s)" + name + '="([^"]*)"'))?.[1];
const read = async (z, path) => (await z.file(path)?.async("string")) || "";
const cell = (row, col) => String.fromCharCode(65 + col) + row;
export async function links(z, path) {
  const i = path.lastIndexOf("/") + 1,
    base = path.slice(0, i);
  const xml = await read(z, base + "_rels/" + path.slice(i) + ".rels");
  const map = new Map();
  for (const [line] of xml.matchAll(/<Relationship\b[^>]+>/g)) {
    const target = attr(line, "Target");
    if (!target || attr(line, "TargetMode") === "External") continue;
    const url = new URL(target, "https://local/" + base);
    if (url.origin === "https://local")
      map.set(attr(line, "Id"), decodeURIComponent(url.pathname.slice(1)));
  }
  return map;
}
export async function importDrawings(z, sheet, rows, store) {
  const media = {},
    seen = new Map(),
    issues = [],
    locations = new Map();
  async function add(path, row, col) {
    if (!path?.startsWith("xl/media/") || !z.file(path)) {
      issues.push([row || 0, "图片引用无法读取，请重新插入"]);
      return;
    }
    let h = seen.get(path);
    if (!h) {
      const b = await z.file(path).async("uint8array");
      try {
        const blob = await imageBlob(b);
        h = await digest(b);
        if (store) await store(h, blob);
        else media[h] = blob;
        seen.set(path, h);
      } catch (e) {
        issues.push([row || 0, e.message]);
        return;
      }
    }
    if (!(row >= 2 && row <= 100001 && col >= 3 && col <= 13)) {
      issues.push([row || 0, "待分配图片", h]);
      return;
    }
    const r = (rows[row - 1] ??= Array(14).fill(""));
    const key = cell(row, col),
      n = 1 + (locations.get(key) || 0);
    locations.set(key, n);
    const token = "【图" + n + "】";
    r[col] = r[col].includes(token)
      ? r[col].replace(token, tag(h))
      : r[col] + tag(h);
  }
  const sheetXml = await read(z, sheet),
    rels = await links(z, sheet);
  for (const [, id] of sheetXml.matchAll(
    /<(?:\w+:)?drawing\b[^>]*\br:id="([^"]+)"/g,
  )) {
    const file = rels.get(id);
    if (!file) {
      issues.push([0, "找不到图片布局"]);
      continue;
    }
    const drawings = await read(z, file),
      files = await links(z, file);
    for (const [anchor] of drawings.matchAll(
      /<(?:\w+:)?(?:oneCell|twoCell|absolute)Anchor\b[\s\S]*?<\/(?:\w+:)?(?:oneCell|twoCell|absolute)Anchor>/g,
    )) {
      const img = anchor.match(/\b(?:r:)?embed="([^"]+)"/)?.[1];
      if (!img) {
        if (anchor.includes("blip"))
          issues.push([0, "不加载外链图片，请使用嵌入式图片"]);
        continue;
      }
      const row = Number(anchor.match(/<(?:\w+:)?row>(\d+)/)?.[1]) + 1,
        col = Number(anchor.match(/<(?:\w+:)?col>(\d+)/)?.[1]);
      await add(files.get(img), row, col);
    }
  }
  const wps = new Map(),
    wpsFiles = await links(z, "xl/cellimages.xml");
  for (const [pic] of (await read(z, "xl/cellimages.xml")).matchAll(
    /<(?:\w+:)?pic\b[\s\S]*?<\/(?:\w+:)?pic>/g,
  )) {
    wps.set(
      pic.match(/cNvPr\b[^>]*\bname="([^"]+)"/)?.[1],
      wpsFiles.get(pic.match(/embed="([^"]+)"/)?.[1]),
    );
  }
  const rich = "xl/richData/richValueRel.xml",
    richFiles = await links(z, rich);
  const names = Array.from(
    (await read(z, rich)).matchAll(/<rel\b[^>]*r:id="([^"]+)"/g),
    (m) => richFiles.get(m[1]),
  );
  const values = Array.from(
    (await read(z, "xl/richData/rdrichvalue.xml")).matchAll(
      /<rv\b[^>]*>\s*<v>(\d+)<\/v>/g,
    ),
    (m) => names[+m[1]],
  );
  const metadata = await read(z, "xl/metadata.xml");
  const indices = Array.from(
    (
      metadata.match(/<valueMetadata\b[\s\S]*?<\/valueMetadata>/)?.[0] || ""
    ).matchAll(/<rc\b[^>]*\bv="(\d+)"/g),
    (m) => +m[1],
  );
  if (wps.size || names.length || /DISPIMG| vm="/.test(sheetXml)) {
    for (const [, attrs, body = ""] of sheetXml.matchAll(
      /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
    )) {
      const pos = attr(attrs, "r")?.match(/^([A-N])(\d+)$/),
        vm = Number(attr(attrs, "vm")),
        id = body.match(/DISPIMG\((?:&quot;|")([^"&]+)/)?.[1];
      if (!pos || (!vm && !id)) continue;
      const row = +pos[2],
        col = pos[1].charCodeAt(0) - 65;
      if (row > 100001) continue;
      (rows[row - 1] ??= Array(14).fill(""))[col] = "";
      await add(id ? wps.get(id) : values[indices[vm - 1] ?? vm - 1], row, col);
    }
  }
  return { media, issues };
}
export async function exportDrawings(z, rows, media) {
  const drawings = [],
    files = new Map(),
    heights = new Map(),
    dimensions = new Map();
  for (const [h, b] of Object.entries(media)) {
    let ratio = 1.35;
    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(b);
      ratio = bitmap.width / bitmap.height;
      bitmap.close();
    } else if (b.type === "image/png") {
      const header = new DataView(await b.slice(0, 24).arrayBuffer());
      ratio = header.getUint32(16) / header.getUint32(20);
    }
    dimensions.set(h, [
      Math.max(1, Math.round(Math.min(130, 96 * ratio) * 9525)),
      Math.max(1, Math.round(Math.min(96, 130 / ratio) * 9525)),
    ]);
  }
  for (const [r, row] of rows.entries()) {
    for (let c = 3; c < 14; c++) {
      let n = 0;
      row[c] = String(row[c] ?? "").replace(imagePattern, (_, h) => {
        const blob = media[h];
        if (!blob) throw Error("缺少题目图片，无法导出");
        if (!files.has(h)) files.set(h, { id: files.size + 1, blob });
        const file = files.get(h),
          num = drawings.length + 1,
          offset = n++ * 104 + 30;
        const [cx, cy] = dimensions.get(h);
        heights.set(
          r + 1,
          Math.min(400, Math.max(heights.get(r + 1) || 0, offset + 104)),
        );
        drawings.push(
          "<xdr:oneCellAnchor><xdr:from><xdr:col>" +
            c +
            "</xdr:col><xdr:colOff>19050</xdr:colOff><xdr:row>" +
            (r + 1) +
            "</xdr:row><xdr:rowOff>" +
            offset * 9525 +
            '</xdr:rowOff></xdr:from><xdr:ext cx="' +
            cx +
            '" cy="' +
            cy +
            '"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="' +
            num +
            '" name="Praxis ' +
            num +
            '"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId' +
            file.id +
            '"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>',
        );
        return "【图" + n + "】";
      });
    }
  }
  if (!drawings.length) return heights;
  const relations = (rows) =>
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    rows
      .map(
        ([type, target], i) =>
          '<Relationship Id="rId' +
          (i + 1) +
          '" Type="' +
          rel +
          "/" +
          type +
          '" Target="' +
          target +
          '"/>',
      )
      .join("") +
    "</Relationships>";
  const links = [];
  for (const { id, blob } of files.values()) {
    const ext = blob.type.split("/")[1],
      path = "media/image" + id + "." + ext;
    z.file("xl/" + path, await blob.arrayBuffer());
    links.push(["image", "../" + path]);
  }
  z.file(
    "xl/worksheets/_rels/sheet3.xml.rels",
    relations([["drawing", "../drawings/drawing1.xml"]]),
  );
  z.file(
    "xl/drawings/drawing1.xml",
    '<xdr:wsDr xmlns:xdr="' +
      draw +
      '/spreadsheetDrawing" xmlns:a="' +
      draw +
      '/main" xmlns:r="' +
      rel +
      '">' +
      drawings.join("") +
      "</xdr:wsDr>",
  );
  z.file("xl/drawings/_rels/drawing1.xml.rels", relations(links));
  return heights;
}
