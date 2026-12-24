import { preview } from "vite";
import { chromium } from "@playwright/test";
import { workbook } from "../src/book.js";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 24802 } });
const b = await chromium.launch({ channel: "msedge" });
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 800 },
    isMobile: true,
    hasTouch: true,
    colorScheme: "dark",
  });
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await p.goto(server.resolvedUrls.local[0]);
  const rows = Array.from({ length: 105 }, (_, i) => [
    String(i + 1),
    i === 0 ? "筛选" : "第二章",
    i === 0 ? "多选题" : "单选题",
    i === 0 ? "请选择符合条件的选项。" : "自动跳转测试题 " + i,
    "甲",
    "乙",
    "丙",
    "丁",
    "",
    "",
    "",
    "",
    i === 0 ? "ACD" : "A",
    "",
  ]);
  await p.locator("input[type=file]").setInputFiles({
    name: "exercise.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(await workbook(["练习测试"], rows)),
  });
  await click("确认导入");
  await p.getByText("开始今日任务", { exact: true }).waitFor();
  await click("刷题");
  await p.getByPlaceholder("搜索题号、内容").fill("请选择");
  await click("首页");
  await click("顺序练习");
  await p.getByText(/1 \/ 105/).waitFor();
  for (const i of [0, 1, 2]) await p.locator(".option").nth(i).click();
  await click("提交答案");
  await p.locator(".missed").waitFor();
  await p.waitForTimeout(930);
  assert.equal(await p.locator(".good").count(), 2);
  assert.equal(await p.locator(".option.bad").count(), 1);
  assert.equal(await p.locator(".option.missed").count(), 1);
  if (process.env.SHOT) await p.screenshot({ path: "test-results/missed.png" });
  await p.reload();
  await p
    .locator(".hero .primary, section > button.solid")
    .filter({ hasText: /^继续/ })
    .first()
    .click();
  await p.locator(".missed").waitFor();
  await click("下一题");
  await p.locator(".option").first().click();
  await p.waitForTimeout(300);
  assert.equal(
    await p.locator(".question-card progress").getAttribute("value"),
    "2",
  );
  await p.getByText(/3 \/ 105/).waitFor();
  await p.locator(".option").first().click();
  await click("下一题");
  await p.waitForTimeout(960);
  assert.equal(
    await p.locator(".question-card progress").getAttribute("value"),
    "4",
  );
  await click("我的");
  await click("刷题设置");
  await p.locator("button[aria-label^=自动下一题延迟]").click();
  await click("0.3 秒");
  await click("首页");
  await p
    .locator(".hero .primary, section > button.solid")
    .filter({ hasText: /^继续/ })
    .first()
    .click();
  await p.evaluate(async () => {
    for (let i = 4; i < 104; i++) {
      document.querySelector(".option").click();
      for (let j = 0; j < 300; j++) {
        await new Promise((r) => setTimeout(r, 10));
        if (document.querySelector(".question-card progress")?.value === i + 1)
          break;
        if (j === 299) throw Error("wrong index " + i);
      }
    }
  });
  p.once("dialog", (d) => d.accept());
  await click("结束练习");
  await p.getByText(/累计 103 次作答/).waitFor();
  assert.match(await p.locator("main").innerText(), /未刷\s*2\s*错题/);
  await click("继续刷完");
  await p.getByText(/1 \/ 2/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "mobile feedback, reload, filters, auto 100, manual race and remaining passed",
  );
} finally {
  await b.close();
  await server.close();
}
