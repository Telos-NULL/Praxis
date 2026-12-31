import { stage, mark, localImage, partsOf, imageIds } from "./media.js";
import { digest, ids, packageBank, imageBlob } from "./assets.js";
import Zip from "./zip.js";
import { duplicates, marking } from "./practice.js";
import { parse, exportRows } from "./import.js";
import { workbook } from "./book.js";
import { sync } from "./sync/run.js";
import {
  database,
  readProjection,
  loadParts,
  saveParts,
  insert,
  hash,
} from "./data.js";
async function run({ op, file, qs, meta, rows, config }) {
  if (op === "parse") {
    let n = 0;
    if (file.size > 160e6) throw Error("文件超过 160 MB，请拆分导入");
    const bytes = await file.arrayBuffer();
    const fingerprint = await digest(bytes);
    const p = await parse(bytes, async (h, b) => {
      await stage(h, b, config?.task);
      postMessage({ step: "读取图片 " + ++n });
    });
    p.fingerprint = fingerprint;
    p.duplicates = duplicates(p.qs);
    return p;
  }
  if (op === "duplicates") return duplicates(await loadParts(config.parts));
  if (op === "export" || op === "package") {
    const media = {};
    for (const h of ids(qs)) {
      media[h] = await localImage(h);
      if (!media[h]) throw Error("图片未就绪，请下载后重试");
    }
    return op === "package"
      ? packageBank(Zip, meta, qs, media)
      : workbook(meta, rows || exportRows(qs), media, qs);
  }
  if (op === "save") return saveParts(qs);
  if (op === "sync")
    return sync(
      config,
      (step) => postMessage({ step }),
      controller.signal,
      (committed) => postMessage({ committed }),
    );
  const db = await database;
  if (op === "project") {
    const states = await readProjection(db);
    for (const s of states)
      if (s.bank.mediaParts?.length) s.bank.media = await imageIds([s.bank]);
    return states;
  }
  if (op === "history") {
    const tx = db.transaction("events"),
      idx = tx.store.index("history"),
      list = [],
      multi = {},
      conflicts = new Set(config.conflicts),
      keys = config.ids || [config.q];
    for (const id of keys) {
      const key = [config.b, id, config.epoch];
      let cursor = await idx.openCursor(
        IDBKeyRange.bound(key, [...key, []]),
        "prev",
      );
      const changes = new Map();
      let count = 0;
      while (cursor && (config.answer || count < 100)) {
        const e = cursor.value;
        if (e.type === "confidence" && !changes.has(e.target))
          changes.set(e.target, e.value);
        if (
          e.type === "answer" &&
          e.b === config.b &&
          e.q === id &&
          e.epoch === config.epoch
        ) {
          if (!conflicts.has(e.id)) {
            if (config.answer && typeof e.pick === "string") {
              const key = e.multi || marking(config.answer, e.pick).category;
              multi[key] = (multi[key] || 0) + 1;
            }
            if (changes.has(e.id))
              e.rating = changes.get(e.id)
                ? "fuzzy"
                : e.ok
                  ? "known"
                  : "forgotten";
            if (count++ < 100) list.push(e);
          }
        }
        cursor = await cursor.continue();
      }
    }
    return { multi, rows: list.sort((a, b) => b.time - a.time).slice(0, 100) };
  }
  if (op === "backup") {
    const events = await db.getAll("events"),
      parts = {};
    for (const h of new Set(events.flatMap((e) => partsOf(e))))
      parts[h] = await db.get("parts", h);
    const media = {};
    for (const h of await imageIds(events)) {
      const blob = await localImage(h);
      if (!blob) throw Error("图片缺失，无法完整备份");
      media[h] = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result.split(",")[1]);
        r.onerror = reject;
        r.readAsDataURL(blob);
      });
    }
    return await new Response(
      new Blob([JSON.stringify({ format: "praxis/3", events, parts, media })])
        .stream()
        .pipeThrough(new CompressionStream("gzip")),
    ).blob();
  }
  if (op === "restore") {
    const data = JSON.parse(
      await new Response(
        file.stream().pipeThrough(new DecompressionStream("gzip")),
      ).text(),
    );
    if (data.format !== "praxis/3") throw Error("备份格式错误");
    for (const h of new Set(data.events.flatMap((e) => partsOf(e)))) {
      if ((await hash(JSON.stringify(data.parts[h]))) !== h)
        throw Error("备份不完整");
      await db.put("parts", data.parts[h], h);
    }
    for (const h of await imageIds(data.events)) {
      if (!data.media?.[h]) throw Error("备份缺少图片");
      await stage(
        h,
        await imageBlob(
          Uint8Array.from(atob(data.media[h]), (x) => x.charCodeAt(0)),
        ),
      );
      await mark(h, { permanent: true });
    }
    await insert(data.events);
  }
}
let controller;
onmessage = async ({ data }) => {
  if (data.cancel) {
    controller?.abort();
    return;
  }
  controller = new AbortController();
  try {
    postMessage({ result: await run(data) });
  } catch (e) {
    controller.abort();
    postMessage({
      error: e.message,
      status: e.status,
      retryAfter: e.retryAfter,
    });
  }
};
