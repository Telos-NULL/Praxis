import { createServer } from "vite";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const server = await createServer({
  server: { host: "127.0.0.1", port: 24803 },
});
await server.listen();
const browser = await chromium.launch({ channel: "msedge" });
try {
  const p = await browser.newPage();
  await p.goto(server.resolvedUrls.local[0]);
  await p.waitForSelector("h1");
  const result = await p.evaluate(async () => {
    const { database, insert, readProjection, saveParts } =
      await import("/src/data.js");
    const { remainingPosition } = await import("/src/practice.js");
    const db = await database;
    const ids = ["a", "b", "c", "d"],
      rows = ids.map((id, i) => ({
        id,
        n: String(i + 1),
        c: "chapter",
        k: 0,
        t: "test " + id,
        o: ["A", "B"],
        a: "A",
      }));
    const parts = await saveParts(rows);
    const events = [
      { id: "bank", type: "bank", parts, meta: ["恢复测试"], count: 4 },
      {
        id: "task",
        type: "task",
        parts: await saveParts(ids),
        total: 4,
        version: "bank",
        mode: "顺序练习",
      },
    ];
    function answer(id, q, position, ordinal = 0) {
      return {
        id,
        type: "answer",
        session: "task",
        q,
        ok: true,
        rating: "known",
        pick: "A",
        position,
        ordinal,
        day: 123,
      };
    }
    events.push(
      answer("one", "a", 0),
      answer("two", "a", 0),
      answer("three", "c", 2),
    );
    await insert(
      events.map((e, i) => ({
        ...e,
        b: "sample",
        time: i + 1,
        round: "",
        epoch: "",
      })),
      false,
    );
    const [s] = await readProjection(db),
      task = s.tasks.get("task");
    return [
      s.attempts,
      s.conflicts.size,
      remainingPosition(ids, task),
      s.states.size,
      s.right,
    ];
  });
  assert.deepEqual(result, [2, 1, 1, 2, 2]);
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await p.reload();
  await click("继续刷题");
  await p.getByText("test b", { exact: true }).waitFor();
  await p.locator(".option").first().click();
  await click("下一题");
  await p.getByText("test d", { exact: true }).waitFor();
  await p.goBack();
  await p.evaluate(async () => {
    const { database, insert, saveParts } = await import("/src/data.js");
    const parts = await saveParts(
      ["a", "b", "d", "new"].map((id) => ({
        id,
        n: id,
        c: "chapter",
        k: 0,
        t: "test " + id,
        o: ["A", "B"],
        a: "A",
      })),
    );
    await insert(
      [
        {
          id: "updated",
          time: Date.now() + 1,
          b: "sample",
          type: "bank",
          parts,
          meta: ["更新后"],
          count: 4,
        },
      ],
      false,
    );
  });
  await p.reload();
  await p
    .locator(".hero .primary, section > button.solid")
    .filter({ hasText: /^继续/ })
    .first()
    .click();
  await p.getByText("test d", { exact: true }).waitFor();
  p.once("dialog", (d) => d.accept());
  await click("结束练习");
  await p
    .getByText(/未刷\s*2/)
    .first()
    .waitFor();
  console.log(
    "duplicate submit suppressed; missing middle position, version change and recovery passed",
  );
} finally {
  await browser.close();
  await server.close();
}
