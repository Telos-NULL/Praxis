import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { parse } from "../src/import.js";
import { kinds } from "../src/book.js";
export async function bankIndex(dir = "public/banks") {
  const banks = [];
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort(
    (a, b) => a.name.localeCompare(b.name),
  )) {
    const file = entry.name;
    if (
      !entry.isFile() ||
      !/\.(xlsx|praxis)$/i.test(file) ||
      /^(~\$|\.)/.test(file)
    )
      continue;
    try {
      const bytes = await readFile(join(dir, file));
      if (bytes.length > 160e6) throw Error("超过 160 MB");
      const { meta, qs, errors, warnings } = await parse(bytes);
      if (errors.length) throw Error(JSON.stringify(errors.slice(0, 3)));
      const [name, shortName, category, description, version] = meta;
      const id = meta[7] ? "id:" + meta[7] : "file:" + file;
      if (banks.some((b) => b.id === id)) throw Error("题库 ID 重复");
      const types = {};
      for (const q of qs) types[kinds[q.k]] = (types[kinds[q.k]] || 0) + 1;
      banks.push({
        id,
        file,
        name,
        shortName,
        category: category || "未分类",
        description,
        version,
        count: qs.length,
        types,
        groupName: meta[9] || "章节",
        chapters: new Set(qs.map((q) => q.c)).size,
        size: bytes.length,
        hash: createHash("sha256").update(bytes).digest("hex"),
      });
      if (warnings.length)
        console.warn(file, warnings.length, "条提醒", warnings[0]);
    } catch (e) {
      console.warn("跳过题库", file, e.message);
    }
  }
  return { version: 1, banks };
}
export function libraryPlugin() {
  return {
    name: "praxis-banks",
    async generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "banks/index.json",
        source: JSON.stringify(await bankIndex()),
      });
    },
    configureServer(server) {
      server.middlewares.use("/banks/index.json", async (req, res, next) => {
        try {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(await bankIndex()));
        } catch (e) {
          next(e);
        }
      });
    },
  };
}
