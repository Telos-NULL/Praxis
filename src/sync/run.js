import { client, detect } from "./platform.js";
import { database, insert, hash, readProjection, loadParts } from "../data.js";
import { dayKey } from "../memory.js";
import { bankReport, renderBoard, publishBoard } from "./board.js";
const root = "praxis-v3/manifest.json",
  path = (h) => "praxis-v3/objects/" + h.slice(0, 2) + "/" + h + ".gz.txt";
async function pack(rows) {
  const stream = new Blob([JSON.stringify(rows)])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
async function unpack(text, h) {
  const stream = new Blob([Uint8Array.from(atob(text), (x) => x.charCodeAt(0))])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  const raw = await new Response(stream).text();
  if ((await hash(raw)) !== h) throw Error("远端分片校验失败");
  return JSON.parse(raw);
}
export async function sync(
  {
    url,
    branch,
    token,
    allowPublic,
    board = true,
    manual = false,
    force = false,
    publicBoard = false,
  },
  report,
) {
  const db = await database,
    provider = detect(url),
    stats = { pulled: 0, requests: 0, sent: 0, received: 0 };
  const api = client(provider, url, token, branch, { stats, report });
  const info = await api.check();
  if (provider === "github" && info.repo.toLowerCase() === "telos-null/praxis")
    throw Error("请使用独立的数据仓库，不能绑定网页源码仓库");
  stats.public = info.visibility !== "私有";
  stats.repo = "https://" + provider + ".com/" + info.repo;
  stats.branch = info.branch;
  if (info.visibility !== "私有" && !allowPublic)
    throw Error("公共仓库会公开题目、答案与进度，请改用私有仓库或手动确认公开");
  const space = provider + "/" + info.repositoryId + "/" + info.branch;
  const binding = await db.get("settings", "space");
  if (binding && binding !== space)
    throw Error(
      "当前本地空间已绑定其他仓库。请使用独立浏览器配置切换，避免混传。",
    );
  await db.put("settings", space, "space");
  await db.put(
    "settings",
    { repo: stats.repo, branch: info.branch, public: stats.public },
    "bound",
  );
  const size = async (h, text) => {
    const bytes = Math.floor((text.replace(/=+$/, "").length * 3) / 4);
    await db.put("settings", bytes, space + ":" + h);
  };
  const queue = await db.getAll("queue");
  async function download(h, table) {
    if (!/^[a-f0-9]{64}$/.test(h)) throw Error("分片标识错误");
    if (await db.getKey(table, h)) return;
    const f = await api.read(path(h));
    if (!f) throw Error("远端分片缺失，已停止同步");
    const rows = await unpack(f.text, h);
    await size(h, f.text);
    if (table === "blocks") {
      for (const e of rows)
        if (e.parts) for (const part of e.parts) await download(part, "parts");
      await insert(rows, false);
      stats.pulled += rows.length;
      await db.put(table, [...new Set(rows.flatMap((e) => e.parts || []))], h);
    } else {
      await db.put(table, rows, h);
    }
  }
  async function upload(h, rows) {
    const key = space + ":" + h;
    if (await db.getKey("settings", key)) return;
    const text = await pack(rows);
    if (text.length > 730000) throw Error("单个分片过大，请缩短超长题目");
    try {
      await api.write(path(h), text, undefined, "保存 Praxis 数据块");
    } catch (e) {
      if (![400, 409, 422].includes(e.status)) throw e;
      const existing = await api.read(path(h));
      if (!existing) throw e;
      await unpack(existing.text, h);
    }
    await size(h, text);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const f = await api.read(root);
    let revision = f?.sha;
    const prev = await db.get("settings", "head");
    if (!f && prev) throw Error("远端索引已消失，暂停写入");
    const index = f ? JSON.parse(f.text) : { schema: 3, blocks: [] };
    if (index.schema !== 3 || !Array.isArray(index.blocks))
      throw Error("不支持的远端索引");
    index.pages ||= [];
    if (
      prev &&
      (index.pages.length < prev.pages.length ||
        prev.pages.some((h, i) => index.pages[i] !== h))
    )
      throw Error("远端历史回退，已停止写入");
    let unseen = [];
    for (const h of index.pages.slice(prev?.pages.length || 0)) {
      if (!/^[a-f0-9]{64}$/.test(h)) throw Error("分页索引无效");
      const page = await api.read(path(h));
      if (!page) throw Error("远端分页缺失");
      unseen.push(...(await unpack(page.text, h)));
    }
    unseen.push(...index.blocks);
    const known = new Set(unseen);
    if (prev?.blocks.some((h, i) => unseen[i] !== h))
      throw Error("检测到远端历史回退，已停止写入");
    for (const h of unseen.slice(prev?.blocks.length || 0))
      await download(h, "blocks");
    for (const e of queue)
      if (e.parts)
        for (const h of e.parts) await upload(h, await db.get("parts", h));
    let added = [],
      references = new Map();
    for (let i = 0; i < queue.length; i += 256) {
      const rows = queue.slice(i, i + 256),
        h = await hash(JSON.stringify(rows));
      if (!known.has(h)) {
        await upload(h, rows);
        references.set(h, [...new Set(rows.flatMap((e) => e.parts || []))]);
        added.push(h);
        index.blocks.push(h);
      }
    }
    if (added.length || !f) {
      while (index.blocks.length >= 256) {
        const page = index.blocks.splice(0, 256),
          h = await hash(JSON.stringify(page));
        await upload(h, page);
        index.pages.push(h);
      }
      try {
        revision = await api.write(
          root,
          JSON.stringify(index),
          f?.sha,
          "同步 Praxis 学习记录",
        );
      } catch (e) {
        if (attempt < 2 && [400, 409, 422].includes(e.status)) continue;
        throw e;
      }
    }
    const refsToAdd = unseen.slice(prev?.blocks.length || 0);
    const tx = db.transaction(["queue", "settings", "blocks"], "readwrite");
    const settings = tx.objectStore("settings"),
      blocks = tx.objectStore("blocks");
    const totals = (await settings.get("objectTotals")) || {
      count: 0,
      bytes: 0,
    };
    const objects = new Set();
    for (const h of [...refsToAdd, ...added]) {
      objects.add(h);
      for (const part of references.get(h) || (await blocks.get(h)) || [])
        objects.add(part);
    }
    for (const h of objects) {
      if (await settings.getKey("counted/" + h)) continue;
      totals.bytes += (await settings.get(space + ":" + h)) || 0;
      totals.count++;
      settings.put(true, "counted/" + h);
    }
    settings.put(totals, "objectTotals");
    for (const e of queue) tx.objectStore("queue").delete(e.id);
    for (const h of added) tx.objectStore("blocks").put(references.get(h), h);
    tx.objectStore("settings").put(index, "head");
    await tx.done;
    try {
      const cached = await db.get("settings", "board-cache");
      stats.boardTime = cached?.time;
      if ((!board && !force) || (stats.public && !publicBoard)) {
        stats.boardStatus = "未启用";
        return stats;
      }
      const day = dayKey(Date.now()),
        now = Date.now();
      if (!force && !manual && cached?.day === day && !cached.retry) {
        if (cached.sha === revision) {
          stats.boardStatus = "无变化";
          return stats;
        }
        if (
          now - cached.checked < 900000 &&
          !queue.some((e) =>
            ["bank", "archive", "remove", "reset", "score"].includes(e.type),
          )
        ) {
          stats.boardStatus = "等待定时更新";
          return stats;
        }
      }
      report?.("更新个人学习看板");
      if (await db.count("queue")) throw Error("有新作答，等待下次同步");
      const states = await readProjection(db);
      if (await db.count("queue")) throw Error("有新作答，等待下次同步");
      const banks = [];
      for (const s of states) {
        if (s.deleted || s.archived) continue;
        const qs = await loadParts(s.bank.parts);
        banks.push({ ...bankReport(s, qs, day), s });
      }
      const sizes = (await db.get("settings", "objectTotals")) || {
        count: 0,
        bytes: 0,
      };
      const body = renderBoard(banks, day, {
        ...sizes,
        pages: index.pages.length,
      });
      const wrote = await publishBoard(api, body, root, revision, now);
      stats.boardStatus = wrote ? "已更新" : "内容一致";
      stats.boardTime = wrote ? now : cached?.time;
      await db.put(
        "settings",
        { time: stats.boardTime, day, sha: revision, checked: now },
        "board-cache",
      );
    } catch (e) {
      stats.boardStatus = "看板待重试 · " + e.message;
      await db
        .put("settings", { retry: true, time: stats.boardTime }, "board-cache")
        .catch(() => {});
    }
    return stats;
  }
}
