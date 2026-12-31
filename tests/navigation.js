import { chromium } from "@playwright/test";
import { preview } from "vite";
import { workbook, kinds } from "../src/book.js";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 24561 } });
const b = await chromium.launch({ channel: "msedge" });
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 850 },
    hasTouch: true,
    isMobile: true,
    colorScheme: "dark",
  });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(server.resolvedUrls.local[0]);
  const cloud = p.locator("button.cloud");
  const { x, y } = await cloud.boundingBox();
  const cd = await p.context().newCDPSession(p);
  await cd.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: x + 22, y: y + 20 }],
  });
  await p.waitForSelector("#cloud fieldset");
  await cd.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await p.goBack();
  await p.locator(".sync-toggle[aria-expanded=false]").waitFor();
  await p.goBack();
  await p.getByText("仅本地保存").waitFor();
  const rows = Array.from({ length: 101 }, (_, i) => [
    String(i + 1),
    "章节",
    kinds[0],
    "测试题 " + i,
    "甲",
    "乙",
    ...Array(6).fill(""),
    "A",
    "",
  ]);
  await p.locator("input[type=file]").setInputFiles({
    name: "navigation.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(await workbook(["返回测试"], rows)),
  });
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await click("确认导入");
  await p.locator(".hero .primary").first().waitFor();
  assert.deepEqual(await p.locator("nav button").allTextContents(), [
    "首页",
    "题库",
    "刷题",
    "复习",
    "统计",
    "我的",
  ]);
  await click("复习");
  await p.getByText("复习中心", { exact: true }).waitFor();
  await p.getByText(/当前题库暂无错题/).waitFor();
  await p.locator(".book-tabs button").last().click();
  await p.getByText(/当前题库暂无模糊题/).waitFor();
  await p.goBack();
  await p.locator(".hero .primary").first().waitFor();
  await click("顺序练习");
  await p.locator(".option").first().waitFor();
  const initial = await p.evaluate(() => history.length);
  await p.evaluate(async () => {
    const until = async (fn) => {
      for (let j = 0; j < 500; j++) {
        if (fn()) return;
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      throw Error("题目未就绪");
    };
    for (let i = 1; i <= 100; i++) {
      await until(
        () =>
          document.querySelector(".option:enabled") &&
          document.body.innerText.includes(i + " / 101"),
      );
      document.querySelector(".option").click();
      const next = () =>
        Array.from(document.querySelectorAll("button:enabled")).find(
          (b) => b.innerText.trim() === "下一题",
        );
      await until(next);
      next().click();
    }
  });
  await p.getByText(/101 \/ 101/).waitFor();
  assert.equal(await p.evaluate(() => history.length), initial);
  await p.goBack();
  await p
    .locator(".hero .primary, section > button.solid")
    .filter({ hasText: /^继续/ })
    .first()
    .click();
  await p.getByText(/101 \/ 101/).waitFor();
  p.once("dialog", (d) => d.accept());
  await click("结束练习");
  await p.getByText(/累计 100 次作答/).waitFor();
  await p.goBack();
  await p.goForward();
  await p.getByText(/累计 100 次作答/).waitFor();
  assert.equal(await p.locator(".option").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Touch hold, back, resume after 100 answers, completed history passed",
  );
} finally {
  await b.close();
  await server.close();
}
