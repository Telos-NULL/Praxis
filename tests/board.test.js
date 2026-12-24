import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeReadme,
  bankReport,
  renderBoard,
  publishBoard,
} from "../src/sync/board.js";
test("保留用户文字、换行与时间，无变化不提交", () => {
  const original = "# 我的笔记\r\n内容";
  const first = mergeReadme(original, "一", 0) + "\r\n末尾";
  assert.equal(mergeReadme(first, "一", 86400000), first);
  const next = mergeReadme(first, "二", 86400000);
  assert.ok(next.startsWith(original) && next.endsWith("末尾"));
  assert.throws(() => mergeReadme(next + next, "", 0));
  assert.throws(() => mergeReadme("<!-- PRAXIS-DASHBOARD-START -->", "", 0));
});
test("并发编辑时基于最新文件重试，数据版本变化禁止写入", async () => {
  let writes = 0,
    text = "说明",
    revision = "1";
  const api = {
    read: async (f) =>
      f === "root" ? { sha: revision } : { text, sha: String(writes) },
    write: async (f, t) => {
      if (++writes === 1) {
        text += " 新增笔记";
        throw Object.assign(Error("conflict"), { status: 409 });
      }
      text = t;
    },
  };
  await publishBoard(api, "学习记录", "root", "1", 0);
  assert.match(text, /说明 新增笔记/);
  assert.equal(writes, 2);
  revision = "2";
  await assert.rejects(publishBoard(api, "旧内容", "root", "1", 0));
  assert.equal(writes, 2);
});
test("统计排除题干、参考答案，转义题库名称，限制章节数量", () => {
  const qs = Array.from({ length: 100000 }, (_, id) => ({
    id,
    k: 4,
    c: "章" + id,
    t: "保密题目",
    a: "保密答案",
  }));
  const s = {
    bank: { meta: ["课程|<img>"] },
    activity: { 1: { fresh: 1, review: 0, repeat: 0 } },
    states: new Map([
      [1, { count: 1, round: "a", rating: "known", level: 1, dueDay: 2 }],
    ]),
    round: "a",
    scores: [],
    attempts: 1,
    objective: 0,
    right: 0,
  };
  const report = bankReport(s, qs, 1);
  assert.equal(report.known, 1);
  assert.equal(report.chapters.length, 20);
  const out = renderBoard([{ s, ...report }], 1, {
    count: 12,
    pages: 0,
    bytes: 123,
  });
  assert.ok(!out.includes("保密") && !out.includes("<img>"));
  assert.match(out, /100.0%/);
});
