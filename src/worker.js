import { parse, exportRows } from "./import.js";
import { workbook } from "./book.js";
import { sync } from "./sync/run.js";
import { database, readProjection, saveParts, insert, hash } from "./data.js";
async function run({ op, file, qs, meta, rows, config }) {
  if (op === "parse") return parse(file);
  if (op === "export") return workbook(meta, rows || exportRows(qs));
  if (op === "save") return saveParts(qs);
  if (op === "sync") return sync(config, (step) => postMessage({ step }));
  const db = await database;
  if (op === "project") return readProjection(db);
  if (op === "history") {
    const tx = db.transaction("events"),
      idx = tx.store.index("history"),
      list = [],
      key = [config.b, config.q, config.epoch];
    let cursor = await idx.openCursor(
      IDBKeyRange.bound(key, [...key, []]),
      "prev",
    );
    while (cursor && list.length < 100) {
      const e = cursor.value;
      if (
        e.type === "answer" &&
        e.b === config.b &&
        e.q === config.q &&
        e.epoch === config.epoch
      )
        list.push(e);
      cursor = await cursor.continue();
    }
    return list;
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
onmessage = async ({ data }) => {
  try {
    postMessage({ result: await run(data) });
  } catch (e) {
    postMessage({
      error: e.message,
      status: e.status,
      retryAfter: e.retryAfter,
    });
  }
};
