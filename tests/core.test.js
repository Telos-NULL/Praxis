import { test } from "node:test";
import assert from "node:assert/strict";
import { workbook, kinds } from "../src/book.js";
import { parse, exportRows, correct } from "../src/import.js";
export const rows = kinds.map((t, i) => [
  String(i + 1),
  "第一章",
  t,
  ["一加一", "偶数", "地球是行星", "首都是____", "解释概念"][i],
  ...(i < 2 ? ["1", "2", "4", "", "", "", "", ""] : Array(8).fill("")),
  ["B", "C,B", "√", "北京｜北京市", "参考"][i],

  "",
]);
test("五种题型与导出再导入", async () => {
  const p = await parse(await workbook(["测试"], rows));
  assert.deepEqual(p.errors, []);
  assert.ok(correct(p.qs[3], "北京市"));
  assert.equal(p.qs[1].a, "BC");
  const q = await parse(await workbook(p.meta, exportRows(p.qs)));
  assert.deepEqual(exportRows(q.qs), exportRows(p.qs));
  assert.equal(p.qs[0].o.length, 3);
  assert.equal(p.qs[0].x, "");
  assert.equal(exportRows(q.qs)[0].length, 14);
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
  for (const n of [1, 2, 3, 4]) {
    const path = "xl/worksheets/sheet" + n + ".xml";
    const content = await published.file(path).async("string");
    assert.equal(content, await generated.file(path).async("string"));
    if (n === 1) assert.match(content, /Praxis/);
  }
});
import {
  forecast,
  changeConfidence,
  remember,
  summary,
  rebuildList,
} from "../src/memory.js";
test("选项 2 到 8 项，解析留空，非连续选项拒绝", async () => {
  const sample = Array.from({ length: 7 }, (_, i) => [
    String(i + 1),
    "",
    "单选题",
    "测试" + i,
    ...Array.from({ length: 8 }, (_, j) => (j < i + 2 ? String(j) : "")),
    "ABCDEFGH"[i + 1],
  ]);
  const p = await parse(await workbook(["可选项"], sample));
  assert.deepEqual(p.errors, []);
  assert.deepEqual(
    p.qs.map((q) => q.o.length),
    [2, 3, 4, 5, 6, 7, 8],
  );
  sample[2][5] = "";
  assert.equal(
    (await parse(await workbook(["缺项"], sample))).errors.length,
    1,
  );
});
test("当天只调整一次跨天记忆等级，模糊不计入客观正确率", () => {
  const s = { activity: {}, states: new Map(), objective: 0, right: 0 },
    v = { count: 0, right: 0 };
  s.states.set("1", v);
  for (const [day, rating] of [
    [1, "forgotten"],
    [1, "known"],
    [1, "known"],
    [2, "known"],
    [3, "known"],
    [3, "known"],
  ]) {
    remember(s, v, { day, rating, subjective: true });
    v.count++;
  }
  assert.equal(v.need, 0);
  assert.equal(v.level, 2);
  assert.equal(v.dueDay, 5);
  assert.equal(forecast(v, "fuzzy", 5).dueDay, 6);
  assert.equal(s.objective, 0);
  assert.equal(summary(s, [{ id: "1", k: 4 }], 3).mastery, "100%");
  assert.deepEqual(
    rebuildList(["a", "b", "c"], {
      inserts: [
        [2, "a"],
        [4, "b"],
      ],
    }),
    ["a", "b", "a", "c", "b"],
  );
});

test("选择题补标模糊保留正误、答题次数和当天记忆等级计算基准", () => {
  for (const ok of [true, false]) {
    const s = { activity: {}, objective: 0, right: 0 },
      v = { right: 0, level: 4, count: 1 };
    remember(s, v, {
      day: 8,
      choice: true,
      id: "a",
      ok,
      rating: ok ? "known" : "forgotten",
    });
    const due = v.due;
    assert.equal(changeConfidence(v, { target: "old", value: true }), false);
    changeConfidence(v, { target: "a", value: true });
    assert.equal(v.level, 3);
    assert.equal(v.wrong, !ok);
    assert.equal(v.rating, "fuzzy");
    changeConfidence(v, { target: "a", value: false });
    assert.equal(v.due, due);
    assert.equal(v.fuzzy, 0);
    assert.equal(s.objective, 1);
    assert.equal(s.right, Number(ok));
  }
});

test("判断题标记模糊仍按实际答案统计，重复作答覆盖题集状态", async () => {
  const { qs, errors } = await parse(await workbook(["判断题测试"], [rows[2]]));
  assert.deepEqual(errors, []);
  const s = { activity: {}, objective: 0, right: 0 },
    v = { right: 0, count: 0 };
  for (const [pick, rating] of [
    ["B", "fuzzy"],
    ["A", "fuzzy"],
    ["A", "known"],
  ]) {
    const ok = correct(qs[0], pick);
    remember(s, v, { day: 12, choice: true, ok, rating });
    v.count++;
    assert.equal(v.wrong, pick === "B");
    assert.equal(v.rating, rating);
  }
  assert.equal(s.objective, 3);
  assert.equal(s.right, 2);
});
