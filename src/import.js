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
export async function parse(file) {
  if (file.size > 40e6) throw Error("文件超过 40 MB，请拆分导入");
  const z = await Zip.loadAsync(file),
    entries = Object.values(z.files);
  if (
    entries.length > 200 ||
    entries.reduce((n, f) => n + (f._data?.uncompressedSize || 0), 0) > 140e6
  )
    throw Error("解压体积过大，请拆分文件");
  const xml = async (name) =>
    (await z.file("xl/" + name + ".xml")?.async("string")) || "";
  const shared = [
    ...(await xml("sharedStrings")).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g),
  ].map((m) => texts(m[1]));
  async function read(n) {
    let out = [];
    for (const m of (await xml("worksheets/sheet" + n)).matchAll(
      /<row\b[^>]*?\br="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g,
    )) {
      if (+m[1] > 100001) throw Error("请将每份题库控制在 10 万行以内");
      let row = Array(14).fill("");
      for (const c of (m[2] || "").matchAll(
        /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
      )) {
        const col = c[1].match(/\br="([A-N])\d+"/)?.[1],
          s = c[2] || "";
        if (!col) continue;
        if (/<f\b/.test(s)) row.formula = "公式请粘贴为值";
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
    !["1", "2"].includes(info[9]?.[1]) ||
    rows[0]?.[12] !== "答案"
  )
    throw Error("请使用 Praxis 模板并保留表头与工作表顺序");
  const meta = fields.map((_, i) => info[i + 1]?.[1] || "");
  if (!meta[0]) throw Error("请在题库信息 B2 填写名称");
  rows.shift();
  return validate(meta, rows);
}
export function validate(meta, rows) {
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
      id = crypto.randomUUID();
    while (o.length && !o.at(-1)) o.pop();
    let e = r.formula === "公式请粘贴为值" ? r.formula : "";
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
      n: n || String(i + 1),
      c: c || "默认章节",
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
    q.k === 2 ? q.o[ABC.indexOf(q.a)] : q.a,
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
