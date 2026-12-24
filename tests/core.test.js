import { test } from "node:test";
import assert from "node:assert/strict";
import { workbook, kinds } from "../src/book.js";
import { parse, exportRows, correct } from "../src/import.js";
export const rows = kinds.map((t, i) => [
  String(i + 1),
  "第一章",
  t,
  ["一加一", "偶数", "地球是行星", "首都是____", "解释概念"][i],
  ...["1", "2", "4", "", "", "", "", ""],
  ["B", "C,B", "√", "北京｜北京市", "参考"][i],
  "解析",
  "简单",
  "",
]);
test("五种题型与导出再导入", async () => {
  const p = await parse(await workbook(["测试"], rows));
  assert.deepEqual(p.errors, []);
  assert.ok(correct(p.qs[3], "北京市"));
  assert.equal(p.qs[1].a, "BC");
  const q = await parse(await workbook(p.meta, exportRows(p.qs)));
  assert.deepEqual(
    q.qs.map((x) => x.id),
    p.qs.map((x) => x.id),
  );
});
test("报告定位行号", async () => {
  const a = structuredClone(rows);
  a[0][12] = "H";
  assert.equal((await parse(await workbook(["测试"], a))).errors[0][0], 2);
});

test("发布模板与 Praxis 导出模板一致", async () => {
  const { readFile } = await import("node:fs/promises");
  const Zip = (await import("../src/zip.js")).default;
  const published = await Zip.loadAsync(
    await readFile(
      new URL("../public/Praxis_题库导入模板.xlsx", import.meta.url),
    ),
  );
  const generated = await Zip.loadAsync(await workbook());
  for (const n of [1, 2, 3]) {
    const path = "xl/worksheets/sheet" + n + ".xml";
    const content = await published.file(path).async("string");
    assert.equal(content, await generated.file(path).async("string"));
    if (n === 1) assert.match(content, /Praxis/);
  }
});
