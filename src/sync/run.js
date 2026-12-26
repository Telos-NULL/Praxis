import { pool, pipeline } from "./transport.js";
import { uploadImages, partsOf, imageIds } from "../media.js";
import { client, detect } from "./platform.js";
import {
  database,
  writeEvents,
  hash,
  readProjection,
  loadParts,
} from "../data.js";
import { dayKey } from "../memory.js";
import { bankReport, renderBoard, publishBoard } from "./board.js";
const root = "praxis-v3/manifest.json",
  path = (h) => "praxis-v3/objects/" + h.slice(0, 2) + "/" + h + ".gz.txt";
async function pack(raw) {
  const stream = new Blob([raw])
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
    expected,
    transport,
    board = true,
    manual = false,
    force = false,
    publicBoard = false,
  },
  report,
  signal,
  committed,
) {
  const started = performance.now();
  const db = await database,
    provider = detect(url),
    stats = { pulled: 0, requests: 0, sent: 0, received: 0 };
  const api = client(provider, url, token, branch, {
    stats,
    report,
    signal,
    transport,
  });
  const phases = (stats.phases = {});
  let last = started;
  function phase(name) {
    const now = performance.now();
    phases[name] = (phases[name] || 0) + Math.round(now - last);
    last = now;
  }
  stats.hits = 0;
  const info = await api.check();
  phase("仓库检查");
  if (provider === "github" && info.repo.toLowerCase() === "telos-null/praxis")
    throw Error("请使用独立的数据仓库，不能绑定网页源码仓库");
  stats.public = info.visibility !== "私有";
  stats.repo = "https://" + provider + ".com/" + info.repo;
  stats.branch = info.branch;
  if (info.visibility !== "私有" && !allowPublic)
    throw Error("公共仓库会公开题目、答案与进度，请改用私有仓库或手动确认公开");
  const space = provider + "/" + info.repositoryId + "/" + info.branch;
  if (
    !expected ||
    space !== expected ||
    (await db.get("settings", "space")) !== space
  )
    throw Error("仓库身份或分支已变更，已停止同步");
  const byteSize = (text) =>
    Math.floor((text.replace(/=+$/, "").length * 3) / 4);
  const queue = await db.getAll("queue");
  const tipKey = space + ":tip",
    tip = await db.get("settings", tipKey);
  const batches = (keys, fn) => pool(keys, api.parallel, fn, signal, stats);
  async function missing(keys, table, prefix = "") {
    if (!keys.length) return [];
    const tx = db.transaction(table);
    const found = await Promise.all(
      keys.map((h) => tx.store.getKey(prefix + h)),
    );
    const pending = keys.filter((h, i) => !found[i]);
    stats.hits += keys.length - pending.length;
    return pending;
  }
  async function download(h, table) {
    if (!/^[a-f0-9]{64}$/.test(h)) throw Error("分片标识错误");
    const key = table === "blocks" ? "pending/" + h : h;
    if (table === "blocks" && (await db.getKey(table, key))) {
      stats.hits++;
      return db.get(table, key);
    }
    const f = await api.read(path(h));
    if (!f) throw Error("远端分片缺失，已停止同步");
    const rows = await unpack(f.text, h);
    signal?.throwIfAborted();
    const tx = db.transaction([table, "settings"], "readwrite");
    tx.objectStore(table).put(rows, key);
    tx.objectStore("settings").put(byteSize(f.text), space + ":" + h);
    await tx.done;
    return rows;
  }
  async function upload(h, rows) {
    signal?.throwIfAborted();
    const key = space + ":" + h;
    if (await db.getKey("settings", key)) return;
    const text = await pack(JSON.stringify(rows));
    await sendPart(h, text);
  }
  async function sendPart(h, text) {
    signal?.throwIfAborted();
    if (text.length > 730000) throw Error("单个分片过大，请缩短超长题目");
    try {
      await api.write(path(h), text, undefined, "保存 Praxis 数据块");
    } catch (e) {
      if (![400, 409, 422].includes(e.status)) throw e;
      const existing = await api.read(path(h));
      if (!existing) throw e;
      await unpack(existing.text, h);
    }
    await db.put("settings", byteSize(text), space + ":" + h);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const prev = await db.get("settings", "head");
    const unchanged =
      !attempt &&
      !queue.length &&
      prev &&
      info.head &&
      tip?.head === info.head &&
      tip.revision;
    const f = unchanged ? null : await api.read(root);
    let revision = unchanged || f?.sha;
    let index = prev;
    phase("索引检查");
    if (!unchanged) {
      if (!f && prev) throw Error("远端索引已消失，暂停写入");
      index = f ? JSON.parse(f.text) : { schema: 3, blocks: [] };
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
      const pages = index.pages.slice(prev?.pages.length || 0);
      const lists = new Map();
      await batches(pages, async (h) => {
        if (!/^[a-f0-9]{64}$/.test(h)) throw Error("分页索引无效");
        const page = await api.read(path(h));
        if (!page) throw Error("远端分页缺失");
        lists.set(h, await unpack(page.text, h));
      });
      for (const h of pages) unseen.push(...lists.get(h));
      unseen.push(...index.blocks);
      const known = new Set(unseen);
      if (prev?.blocks.some((h, i) => unseen[i] !== h))
        throw Error("检测到远端历史回退，已停止写入");
      const incoming = unseen.slice(prev?.blocks.length || 0);
      const imageEvents = [];
      const pendingIds = new Set(queue.map((e) => e.id));
      const references = new Map(),
        parts = new Set();
      await batches(await missing(incoming, "blocks"), async (h) => {
        const rows = await download(h, "blocks");
        const refs = new Set();
        for (const row of rows) {
          if (row.mediaParts || row.media) imageEvents.push(row);
          pendingIds.delete(row.id);
          for (const part of partsOf(row)) {
            refs.add(part);
            parts.add(part);
          }
        }
        references.set(h, [...refs]);
      });
      await batches(await missing([...parts], "parts"), (h) =>
        download(h, "parts"),
      );
      const receivedMedia = await imageIds(imageEvents);
      const outgoing = queue.filter((e) => pendingIds.has(e.id));
      phase("增量下载与校验");
      await uploadImages(api, space, outgoing, signal, stats);
      phase("图片同步");
      const pending = await missing(
        [...new Set(outgoing.flatMap(partsOf))],
        "settings",
        space + ":",
      );
      await pipeline(
        pending,
        8,
        async (keys) => {
          const tx = db.transaction("parts");
          return Promise.all(
            keys.map(async (h) => {
              const rows = await tx.store.get(h);
              const raw = JSON.stringify(rows);
              if (!rows || (await hash(raw)) !== h)
                throw Error("本地分片缺失或损坏");
              const text = await pack(raw);
              if (text.length > 730000)
                throw Error("单个分片过大，请缩短超长题目");
              return { h, file: path(h), text };
            }),
          );
        },
        async (entries) => {
          if (await api.batch(entries)) {
            const tx = db.transaction("settings", "readwrite");
            for (const { h, text } of entries)
              tx.store.put(byteSize(text), space + ":" + h);
            await tx.done;
          } else for (const { h, text } of entries) await sendPart(h, text);
        },
        signal,
      );
      const added = [];
      for (let i = 0; i < outgoing.length;) {
        const rows = [];
        let bytes = 0;
        while (i < outgoing.length && rows.length < 256 && bytes < 330000) {
          const item = outgoing[i++];
          bytes += JSON.stringify(item).length;
          rows.push(item);
        }
        const h = await hash(JSON.stringify(rows));
        if (!known.has(h)) {
          await upload(h, rows);
          references.set(h, [...new Set(rows.flatMap((e) => partsOf(e)))]);
          added.push(h);
          index.blocks.push(h);
        }
      }
      phase("数据准备与上传");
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

      signal?.throwIfAborted();
      phase("索引提交");
      const tx = db.transaction(
        ["queue", "settings", "blocks", "events"],
        "readwrite",
      );
      try {
        const staged = tx.objectStore("blocks");
        for (const h of incoming) {
          if (!references.has(h)) continue;
          const rows = await staged.get("pending/" + h);
          await writeEvents(tx, rows);
          stats.pulled += rows.length;
          staged.put(references.get(h), h);
          staged.delete("pending/" + h);
        }
        const settings = tx.objectStore("settings"),
          blocks = tx.objectStore("blocks");
        for (const id of receivedMedia)
          settings.put(true, space + ":image/" + id);
        const totals = (await settings.get("objectTotals")) || {
          count: 0,
          bytes: 0,
        };
        const objects = new Set();
        for (const h of [...incoming, ...added]) {
          objects.add(h);
          for (const part of references.get(h) || (await blocks.get(h)) || [])
            objects.add(part);
        }
        await Promise.all(
          [...objects].map(async (h) => {
            const [exists, n] = await Promise.all([
              settings.getKey("counted/" + h),
              settings.get(space + ":" + h),
            ]);
            if (exists) return;
            totals.bytes += n || 0;
            totals.count++;
            settings.put(true, "counted/" + h);
          }),
        );
        settings.put(totals, "objectTotals");
        for (const e of queue) tx.objectStore("queue").delete(e.id);
        for (const h of added)
          tx.objectStore("blocks").put(references.get(h), h);
        tx.objectStore("settings").put(index, "head");
        if (info.head && f && !added.length && !attempt)
          settings.put({ head: info.head, revision }, tipKey);
        else settings.delete(tipKey);
        await tx.done;
      } catch (e) {
        try {
          tx.abort();
        } catch {}
        await tx.done.catch(() => {});
        throw e;
      }
      phase("本地合并");
    } else stats.unchanged = true;
    stats.elapsedMs = Math.round(performance.now() - started);
    stats.dataRequests = stats.requests;
    try {
      const cached = await db.get("settings", "board-cache");
      stats.boardTime = cached?.time;
      if ((!board && !force) || (stats.public && !publicBoard)) {
        stats.boardStatus = "未启用";
        return stats;
      }
      const day = dayKey(Date.now()),
        now = Date.now();
      if (
        !force &&
        (!manual || unchanged) &&
        cached?.timeZone === "Asia/Shanghai" &&
        cached.day === day &&
        !cached.retry
      ) {
        if (cached.sha === revision) {
          stats.boardStatus = "无变化";
          return stats;
        }
        if (
          now - cached.checked < 900000 &&
          !queue.some((e) =>
            [
              "bank",
              "merge",
              "round",
              "archive",
              "remove",
              "reset",
              "score",
            ].includes(e.type),
          )
        ) {
          stats.boardStatus = "等待定时更新";
          return stats;
        }
      }
      if (!force) committed?.({ ...stats, boardStatus: "后台更新中" });
      signal?.throwIfAborted();
      report?.("更新仓库首页");
      if (await db.count("queue")) throw Error("有新作答，等待下次同步");
      const states = await readProjection(db);
      if (await db.count("queue")) throw Error("有新作答，等待下次同步");
      const banks = [];
      for (const s of states) {
        signal?.throwIfAborted();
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
        {
          time: stats.boardTime,
          day,
          sha: revision,
          checked: now,
          timeZone: "Asia/Shanghai",
        },
        "board-cache",
      );
    } catch (e) {
      stats.boardStatus = signal?.aborted
        ? "仓库首页更新已停止，待重试"
        : "仓库首页更新待重试 · " + e.message;
      await db
        .put("settings", { retry: true, time: stats.boardTime }, "board-cache")
        .catch(() => {});
    }
    return stats;
  }
}
