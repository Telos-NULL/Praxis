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
  if (op === "backup") {
    const events = await db.getAll("events"),
      parts = {};
    for (const h of new Set(events.flatMap((e) => e.parts || [])))
      parts[h] = await db.get("parts", h);
    return await new Response(
      new Blob([JSON.stringify({ format: "shuatiba/1", events, parts })])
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
    if (data.format !== "shuatiba/1") throw Error("备份格式错误");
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
    postMessage({ error: e.message });
  }
};
