import { preview } from "vite";
import { chromium } from "@playwright/test";
import { workbook } from "../src/book.js";
import assert from "node:assert/strict";
const server = await preview({ preview: { port: 24809, host: "127.0.0.1" } });
const b = await chromium.launch({ channel: "msedge" });
try {
  for (const width of [390, 1280]) {
    const p = await b.newPage({
      viewport: { width, height: 830 },
      colorScheme: width === 390 ? "dark" : "light",
    });
    p.setDefaultTimeout(6500);
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e.message);
      errors.push(e.message);
    });
    p.on("dialog", (d) => d.accept());
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    const main = p
      .locator(".hero .primary")
      .filter({ hasText: /顺序刷题|继续|新一轮/ });
    const back = () => p.locator(".question-top button").first().click();
    await p.goto(server.resolvedUrls.local[0]);
    const rows = ["多选题", "简答题", "单选题"].map((type, i) => [
      String(i + 1),
      "第一章",
      type,
      "练习题 " + (i + 1),
      ...(i === 1 ? Array(8).fill("") : ["甲", "乙", "丙", "", "", "", "", ""]),
      ["AC", "参考内容", "A"][i],
      "",
    ]);
    const add = async (title) => {
      await p
        .locator("input[type=file]")
        .first()
        .setInputFiles({
          name: title + ".xlsx",
          mimeType: "application/octet-stream",
          buffer: Buffer.from(await workbook([title], rows)),
        });
      await click("确认导入");
      await main.waitFor();
    };
    await add("题库甲");
    assert.match(await main.innerText(), /开始顺序刷题/);
    await main.click();
    await p.locator(".option").first().click();
    await back();
    await click("随机练习");
    await p.locator(".question-card").waitFor();
    const question = () =>
      p
        .locator(".question-card .front,.question-card .stem")
        .first()
        .innerText();
    const random = await question();
    await back();
    await main.waitFor();
    await p.reload();
    await main.click();
    assert.equal(await question(), random);
    await back();
    await p.locator(".paused-tasks summary").click();
    await p
      .locator(".paused-tasks button")
      .filter({ hasText: "顺序练习" })
      .click();
    await p.getByText("已选择 1 项").waitFor();
    await p.locator(".option").nth(2).click();
    await click("提交答案");
    await p.locator(".front").click();
    await p.locator("article").waitFor();
    await p.reload();
    await main.click();
    await p.locator("article").waitFor();
    await p.locator(".rail .known").click();
    await p.getByText("练习题 3", { exact: true }).waitFor();
    await back();
    if (process.env.SHOT)
      await p.screenshot({ path: "test-results/home" + width + ".png" });
    await click("我的");
    const link = p.locator(".back-link");
    await link.hover();
    assert.ok(
      await link.evaluate(
        (e) =>
          parseFloat(getComputedStyle(e).paddingRight) >= 12 &&
          e.offsetHeight >= 44,
      ),
    );
    if (process.env.SHOT)
      await p.screenshot({ path: "test-results/back" + width + ".png" });
    await click("首页");
    await main.click();
    await p.locator(".option").first().click();
    await p
      .getByText(/本轮已全部完成/)
      .first()
      .waitFor();
    await click("首页");
    assert.match(await main.innerText(), /开始新一轮/);
    await main.click();
    await p.getByText("练习题 1", { exact: true }).waitFor();
    await back();
    await click("题库");
    await add("题库乙");
    await click("背题模式");
    await click("下一题");
    await p.locator("article").waitFor();
    await back();
    await p.locator(".subject button").first().click();
    await p.getByRole("option").filter({ hasText: "题库甲" }).click();
    await p.locator(".study-mode").filter({ hasText: "顺序练习" }).waitFor();
    await p.reload();
    await p.locator(".study-mode").filter({ hasText: "背题模式" }).waitFor();
    await main.click();
    await p.locator("article").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      width,
      "sequential, random, draft, recall, completion, new round, back ok",
    );
    await p.close();
  }
} finally {
  await b.close();
  server.httpServer.close();
}
