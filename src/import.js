import {
  ids,
  checkPackage,
  digest,
  imageBlob,
  refs,
  tag,
  imagePattern,
} from "./assets.js";
import { links, importDrawings } from "./excelImages.js";
import Zip from "./zip.js";
import { kinds, ABC, fields } from "./book.js";
const decode = (s) =>
  s
    .replace(/&#(x?)([\da-f]+);/gi, (_, x, n) =>
      String.fromCodePoint(parseInt(n, x ? 16 : 10)),
    )
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
const texts = (s) =>
  [...s.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)]
    .map((m) => decode(m[1]))
    .join("");
export async function parse(file, store) {
  const size = file.size ?? file.byteLength;
  if (size > 160e6) throw Error("文件超过 160 MB，请拆分导入");
  const z = await Zip.loadAsync(file);
  checkPackage(z);
  if (z.file("bank.json")) {
    const { format, meta, qs } = JSON.parse(
      await z.file("bank.json").async("string"),
    );
    if (
      format !== "praxis-bank/1" ||
      !Array.isArray(meta) ||
      !meta[0] ||
      !Array.isArray(qs) ||
      qs.length > 100000
    )
      throw Error("题库文件无效");
    if (
      !meta.slice(0, 10).every((x) => x == null || typeof x === "string") ||
      (meta[10] && !Array.isArray(meta[10])) ||
      qs.some(
        (q) =>
          typeof q.t !== "string" ||
          !Array.isArray(q.o) ||
          q.o.length > 8 ||
          q.o.some((o) => typeof o !== "string") ||
          typeof q.a !== "string",
      )
    )
      throw Error("题库字段格式错误");
    const media = {},
      p = validate(
        meta,
        exportRows(qs).map((r, i) => [...r, qs[i].id, qs[i].personal]),
      );
    for (const h of ids(p.qs)) {
      const bytes = await z.file("media/" + h)?.async("uint8array");
      if (!bytes || (await digest(bytes)) !== h) throw Error("图片校验失败");
      const b = await imageBlob(bytes);
      if (store) await store(h, b);
      else media[h] = b;
    }
    return { ...p, media };
  }
  const workbook = (await z.file("xl/workbook.xml")?.async("string")) || "";
  const rels = await links(z, "xl/workbook.xml"),
    paths = {};
  for (const [sheet] of workbook.matchAll(/<sheet\b[^>]+>/g)) {
    const name = sheet.match(/\bname="([^"]+)"/)?.[1],
      r = sheet.match(/r:id="([^"]+)"/)?.[1];
    paths[name] = rels.get(r);
  }
  const sheets = ["", "使用说明", "题库信息", "题目数据", "分组管理"].map(
    (name, i) => paths[name] || "xl/worksheets/sheet" + i + ".xml",
  );
  const xml = async (name) =>
    (await z.file("xl/" + name + ".xml")?.async("string")) || "";
  const shared = [
    ...(await xml("sharedStrings")).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g),
  ].map((m) => texts(m[1]));
  async function read(n) {
    let out = [];
    for (const m of ((await z.file(sheets[n])?.async("string")) || "").matchAll(
      /<row\b[^>]*?\br="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g,
    )) {
      if (+m[1] > 100001) throw Error("请将每份题库控制在 10 万行以内");
      let row = Array(14).fill("");
      for (const c of (m[2] || "").matchAll(
        /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
      )) {
        const col = c[1].match(/\br="([A-P])\d+"/)?.[1],
          s = c[2] || "";
        if (!col) continue;
        if (/<f\b/.test(s) && !s.includes("DISPIMG"))
          row.formula = "公式请粘贴为值";
        const v = s.match(/<v\b[^>]*>([^<]*)<\/v>/)?.[1] || "";
        row[col.charCodeAt() - 65] = String(
          /\bt="s"/.test(c[1]) ? (shared[v] ?? "") : texts(s) || decode(v),
        ).trim();
      }
      if (row.some(Boolean)) out[m[1] - 1] = row;
    }
    return out;
  }
  const info = await read(2),
    rows = await read(3);
  if (
    info[1]?.[0] !== fields[0] ||
    !["1", "2", "3"].includes(info[9]?.[1]) ||
    rows[0]?.[12] !== "答案"
  )
    throw Error("请使用 Praxis 模板并保留表头与工作表名称");
  const meta = fields.map((_, i) => info[i + 1]?.[1] || "");
  if (!meta[0]) throw Error("请在题库信息 B2 填写名称");
  meta[9] ||= "章节";
  const groups =
    info[9][1] === "3"
      ? (await read(4))
          .slice(1)
          .filter((r) => r?.[1])
          .sort((a, b) => Number(a[0]) - Number(b[0]))
      : [];
  meta[10] = [...new Set(groups.map((r) => r[1]))];
  meta[11] = Object.fromEntries(groups.map((r) => [r[1], r[2]]));
  const available = new Set(),
    { media, issues } = await importDrawings(
      z,
      sheets[3],
      rows,
      store
        ? async (h, b) => {
            available.add(h);
            await store(h, b);
          }
        : null,
    );
  if (rows.shift()?.[15] !== "个人备注")
    for (const row of rows) if (row) row.length = Math.min(row.length, 15);
  const p = validate(meta, rows);
  for (const h of ids(p.qs))
    if (!available.has(h) && !media[h]) throw Error("缺失图片，请检查原文件");
  p.fileWarnings = rows.flatMap((r, i) =>
    r.formula
      ? [[i + 2, "原文件含公式，请核对缓存值或粘贴为值后重新导入"]]
      : [],
  );
  p.errors.push(...issues);
  return { ...p, media, issues };
}
export function validate(meta, rows) {
  const usedIds = new Set();
  const qs = [],
    errors = [],
    warnings = [],
    seen = new Map(),
    nums = new Set();
  rows.forEach((r, i) => {
    if (!r.slice(0, 14).some(Boolean)) return;
    let [n, c, type, t] = r,
      k = kinds.indexOf(type),
      o = r.slice(4, 12),
      a = r[12],
      ax = k === 4 ? "" : refs(a).map(tag).join(""),
      id = /^[a-f0-9-]{36}$/i.test(r[14]) ? r[14] : crypto.randomUUID();
    if (k !== 4) a = a.replace(imagePattern, "").trim();
    if (usedIds.has(id)) id = crypto.randomUUID();
    usedIds.add(id);
    while (o.length && !o.at(-1)) o.pop();
    let e = r.formula === "公式请粘贴为值" ? r.formula : "";
    if (r.slice(3, 14).some((v) => /【图\d+】/.test(v)))
      e = "缺少对应图片，请核对图文标记";
    if (!t || !a || k < 0) e = "请填写题型、题目和答案";
    else if (k < 2) {
      a = [...a.toUpperCase().replace(/[\s,，、]/g, "")].sort().join("");
      if (
        o.length < 2 ||
        o.includes("") ||
        !a ||
        [...a].some((x) => !ABC.slice(0, o.length).includes(x))
      )
        e = "选项缺失或答案超出范围";
      else if (
        new Set(a).size !== a.length ||
        (k === 0 ? a.length !== 1 : a.length < 2)
      )
        e = "答案数量与题型不符";
    } else if (k === 2) {
      a = /^(正确|对|√|true|1)$/i.test(a)
        ? "A"
        : /^(错误|错|×|false|0)$/i.test(a)
          ? "B"
          : "";
      if (!a) e = "判断题答案应为正确或错误";
      o = ["正确", "错误"];
    } else if (
      k === 3 &&
      (a.split(/[；;]/).length !== (t.match(/_{2,}/g)?.length || 1) ||
        a.split(/[；;|｜]/).some((x) => !x.trim()))
    )
      e = "每空使用 ____，不同空用分号分隔";

    if (e) errors.push([i + 2, e]);
    if (n && nums.has(n)) warnings.push([i + 2, "题号重复"]);
    nums.add(n);
    const key = JSON.stringify([t, o]);
    if (seen.has(key))
      warnings.push([i + 2, seen.get(key) === a ? "题目重复" : "同题答案不同"]);
    seen.set(key, a);
    qs.push({
      id,
      ...(ax ? { ax } : {}),
      ...(typeof r[15] === "string" && r[15].trim()
        ? { personal: r[15].trim() }
        : {}),
      n: n || String(i + 1),
      c: c || (meta[8] === "3" ? "未分组" : "默认章节"),
      k,
      t,
      o: k >= 3 ? [] : o,
      a,
      x: r[13],
    });
  });
  if (!qs.length) throw Error("未找到题目，请先填写题目数据");
  return {
    meta,
    qs,
    errors,
    warnings,
  };
}
export const exportRows = (qs) =>
  qs.map((q) => [
    q.n,
    q.c,
    kinds[q.k],
    q.t,
    ...Array.from(ABC, (_, i) => (q.k < 2 ? q.o[i] || "" : "")),
    (q.k === 2 ? q.o[ABC.indexOf(q.a)] : q.a) + (q.ax || ""),
    q.x,
  ]);
export function correct(q, pick) {
  return q.k === 3
    ? q.a.split(/[；;]/).every((s, i) =>
        s
          .split(/[|｜]/)
          .map((x) => x.trim())
          .includes(pick.split(/[；;]/)[i]?.trim()),
      ) && pick.split(/[；;]/).length === q.a.split(/[；;]/).length
    : q.a === pick;
}
