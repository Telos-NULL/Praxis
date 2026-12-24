import { client, detect } from "./platform.js";
import { database, insert, hash } from "../data.js";
const root = "praxis-v2/manifest.json",
  path = (h) => "praxis-v2/objects/" + h.slice(0, 2) + "/" + h + ".gz.txt";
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
export async function sync({ url, branch, token, allowPublic }, report) {
  const db = await database,
    provider = detect(url),
    stats = { pulled: 0, requests: 0, sent: 0, received: 0 };
  const api = client(provider, url, token, branch, { stats, report });
  const info = await api.check();
  if (info.visibility !== "私有" && !allowPublic)
    throw Error("公共仓库会公开题目、答案与进度，请改用私有仓库或手动确认公开");
  const space = provider + "/" + info.repositoryId + "/" + info.branch;
  const binding = await db.get("settings", "space");
  if (binding && binding !== space)
    throw Error(
      "当前本地空间已绑定其他仓库。请使用独立浏览器配置切换，避免混传。",
    );
  await db.put("settings", space, "space");
  const queue = await db.getAll("queue");
  async function download(h, table) {
    if (!/^[a-f0-9]{64}$/.test(h)) throw Error("分片标识错误");
    if (await db.getKey(table, h)) return;
    const f = await api.read(path(h));
    if (!f) throw Error("远端分片缺失，已停止同步");
    const rows = await unpack(f.text, h);
    if (table === "blocks") {
      for (const e of rows)
        if (e.parts) for (const part of e.parts) await download(part, "parts");
      await insert(rows, false);
      stats.pulled += rows.length;
      await db.put(table, true, h);
    } else {
      await db.put(table, rows, h);
      await db.put("settings", true, space + ":" + h);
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
    await db.put("settings", true, key);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const f = await api.read(root);
    const prev = await db.get("settings", "head");
    if (!f && prev) throw Error("远端索引已消失，暂停写入");
    const index = f ? JSON.parse(f.text) : { schema: 2, blocks: [] };
    if (index.schema !== 2 || !Array.isArray(index.blocks))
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
    let added = [];
    for (let i = 0; i < queue.length; i += 256) {
      const rows = queue.slice(i, i + 256),
        h = await hash(JSON.stringify(rows));
      if (!known.has(h)) {
        await upload(h, rows);
        added.push(h);
        index.blocks.push(h);
      }
    }
    if (added.length) {
      while (index.blocks.length >= 256) {
        const page = index.blocks.splice(0, 256),
          h = await hash(JSON.stringify(page));
        await upload(h, page);
        index.pages.push(h);
      }
      try {
        await api.write(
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
    const tx = db.transaction(["queue", "settings", "blocks"], "readwrite");
    for (const e of queue) tx.objectStore("queue").delete(e.id);
    for (const h of added) tx.objectStore("blocks").put(true, h);
    tx.objectStore("settings").put(index, "head");
    await tx.done;
    return stats;
  }
}
