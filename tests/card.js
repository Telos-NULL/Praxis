import { preview } from "vite";
import { chromium } from "@playwright/test";
import { workbook } from "../src/book.js";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 24726 } });
const browser = await chromium.launch({ channel: "msedge" });
let p;
try {
  for (const width of [390, 1280]) {
    const total = width === 390 ? 10000 : 3;
    p = await browser.newPage({
      viewport: { width, height: 800 },
      colorScheme: width === 390 ? "dark" : "light",
      hasTouch: width === 390,
      isMobile: width === 390,
    });
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e);
      console.error(e.message);
    });
    p.setDefaultTimeout(9000);
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    const entry = () => p.locator(".question-top").getByText("答题卡").click();
    const card = p.locator("dialog.card-drawer[open]");
    const go = async (n) => {
      await card.getByLabel("跳转题号").fill(String(n));
      await card.getByText("跳转", { exact: true }).click();
      await card.waitFor({ state: "hidden" });
      await p.waitForFunction(
        (i) => document.querySelector(".question-card progress")?.value === i,
        n,
      );
    };
    await p.goto(server.resolvedUrls.local[0]);
    assert.equal(await p.title(), "Praxis");
    const rows = Array.from({ length: total }, (_, i) => [
      String(i + 1),
      "第一章",
      i ? "单选题" : "多选题",
      "题目 " + (i + 1),
      "甲",
      "乙",
      "丙",
      "丁",
      "",
      "",
      "",
      "",
      i ? "A" : "AC",
      "",
    ]);
    await p.locator("input[type=file]").setInputFiles({
      name: "card.xlsx",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(await workbook(["答题卡测试"], rows)),
    });
    await click("确认导入");
    await click("顺序练习");
    const opts = p.locator(".option");
    await opts.first().click();
    await entry();
    await card.getByText("草稿 1").waitFor();
    assert.ok((await card.locator(".card-line button").count()) < 100);
    assert.ok(
      await card.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.querySelector(".slots").clientHeight > 100,
      ),
    );
    await go(total);
    await opts.nth(1).click();
    await click("下一题");
    await p.getByText("已选择 1 项").waitFor();
    await click("提交答案");
    await entry();
    await card.getByText("漏选 1").waitFor();
    await card.getByText("错误 1").waitFor();
    if (process.env.SHOT)
      await card.screenshot({ path: "test-results/card" + width + ".png" });
    await go(total);
    await p.locator(".question-card aside").waitFor();
    await click("下一题");
    await p.getByText("题目 2", { exact: true }).waitFor();
    await entry();
    await p.goBack();
    await card.waitFor({ state: "hidden" });
    await p.reload();
    await p
      .locator(".hero .primary, section > button.solid")
      .filter({ hasText: /^继续/ })
      .first()
      .click();
    await p.getByText("题目 2", { exact: true }).waitFor();
    await entry();
    await card.getByText("漏选 1").waitFor();
    await p.keyboard.press("Escape");
    await card.waitFor({ state: "hidden" });
    p.once("dialog", (d) => d.accept());
    await click("结束练习");
    await p.getByText(/累计 2 次作答/).waitFor();
    await click("我的");
    assert.equal(
      await p.locator(".contribute a").getAttribute("href"),
      "https://github.com/Telos-NULL/Praxis/issues",
    );
    if (total === 3) {
      await click("首页");
      await click("模拟考试");
      for (let i = 0; i < 3; i++) {
        await p.waitForFunction(
          (n) => document.querySelector(".question-card progress")?.value === n,
          i + 1,
        );
        const many = await p
          .locator(".question-card .question-info")
          .getByText("多选题")
          .count();
        await opts.nth(1).click();
        if (many) await click("提交答案");
      }
      await card.getByText("已答 3").waitFor();
      assert.doesNotMatch(await card.innerText(), /正确|错误|漏选|错选/);
      await p.reload();
      await p
        .locator(".hero .primary, section > button.solid")
        .filter({ hasText: /^继续/ })
        .first()
        .click();
      await entry();
      await card.getByText("已答 3").waitFor();
      await go(1);
      const multi = await p
        .locator(".question-info")
        .getByText("多选题")
        .count();
      if (multi) await opts.nth(1).click();
      await opts.first().click();
      if (multi) {
        await opts.nth(2).click();
        await click("提交答案");
      }
      await card.getByText("交卷", { exact: true }).click();
      await card.getByText("考试结果").waitFor();
      await card.getByText("正确 1").waitFor();
      await card.getByText("关闭").click();
      await p.getByText(/累计 5 次作答/).waitFor();
    }
    assert.deepEqual(errors, []);
    console.log(width, total, "answer card ok");
    await p.close();
  }
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(-650));
  throw e;
} finally {
  await browser.close();
  await server.close();
}
