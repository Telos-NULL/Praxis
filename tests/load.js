import { parse } from "../src/import.js";
import { workbook } from "../src/book.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const n = Number(process.argv[2] || 10000);
let data;
if (process.argv[3]) data = readFileSync(process.argv[3]);
else
  data = await workbook(
    ["大题库"],
    Array.from({ length: n }, (_, i) => [
      String(i + 1),
      "第一章",
      "单选题",
      "测试题 " + i,
      "1",
      "2",
      "",
      "",
      "",
      "",
      "",
      "",
      "B",
    ]),
  );
console.time("解析与校验");
let p = await parse(data);
console.timeEnd("解析与校验");
console.log(p.qs.length, p.errors.slice(0, 1), data.length);
assert.equal(p.qs.length, n);
assert.equal(p.errors.length, 0);
