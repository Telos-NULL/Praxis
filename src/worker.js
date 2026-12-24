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
    const p = await parse(file);
    p.duplicates = duplicates(p.qs);
    return p;
  }
  if (op === "duplicates") return duplicates(await loadParts(config.parts));
  if (op === "export") return workbook(meta, rows || exportRows(qs));
  if (op === "save") return saveParts(qs);
  if (op === "sync")
    return sync(
      config,
      (step) => postMessage({ step }),
      controller.signal,
      (committed) => postMessage({ committed }),
    );
  const db = await database;
  if (op === "project") return readProjection(db);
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
      let count = 0;
      while (cursor && (config.answer || count < 100)) {
        const e = cursor.value;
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
    for (const h of new Set(events.flatMap((e) => e.parts || [])))
      parts[h] = await db.get("parts", h);
    return await new Response(
      new Blob([JSON.stringify({ format: "praxis/3", events, parts })])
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
    for (const h of new Set(data.events.flatMap((e) => e.parts || []))) {
      if ((await hash(JSON.stringify(data.parts[h]))) !== h)
        throw Error("备份不完整");
      await db.put("parts", data.parts[h], h);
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
