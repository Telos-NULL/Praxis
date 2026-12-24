import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { workbook } from "../src/book.js";
const builds = ["a222222", "b333333"];
for (const id of builds)
  execFileSync(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "build",
      "--outDir",
      "test-results/" + id,
    ],
    {
      env: {
        ...process.env,
        GITHUB_SHA: id,
        GITHUB_REPOSITORY: "Telos-NULL/Praxis",
      },
    },
  );
let live = 0;
const server = createServer((req, res) => {
  try {
    const path =
      decodeURIComponent(req.url.split("?")[0]).slice(8) || "index.html";
    if (path.includes("..")) throw Error();
    const file = readFileSync("test-results/" + builds[live] + "/" + path);
    res.writeHead(200, {
      "Content-Type":
        {
          html: "text/html; charset=utf-8",
          js: "text/javascript",
          css: "text/css",
          json: "application/json",
          webmanifest: "application/manifest+json",
        }[path.split(".").at(-1)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(file);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((resolve) => server.listen(23532, "127.0.0.1", resolve));
const browser = await chromium.launch({ channel: "msedge" });
const rows = Array.from({ length: 7 }, (_, i) => [
  String(i + 1),
  "第一章",
  "简答题",
  "请解释概念 " + (i + 1),
  ...Array(8).fill(""),
  "要点一\n要点二",
  "",
]);
const data = Buffer.from(await workbook(["记忆测试"], rows));
let p;
try {
  for (const width of [1280, 390]) {
    live = 0;
    p = await browser.newPage({
      viewport: { width, height: 850 },
      colorScheme: "light",
    });
    p.setDefaultTimeout(8500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    await p.goto("http://127.0.0.1:23532/Praxis/");
    await p.waitForSelector(".brand");
    await p.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await p.reload();
    await p.waitForSelector(".brand");
    await p.emulateMedia({ colorScheme: "dark" });
    await p.waitForSelector("html.dark");
    await p.locator(".theme-cycle").click();
    await p.waitForSelector("html:not(.dark)");
    await p.locator(".theme-cycle").click();
    await p.waitForSelector("html.dark");
    await p.waitForTimeout(720);
    assert.equal(
      await p.evaluate(() => document.documentElement.dataset.themeShape),
      "circle",
    );
    await p.locator("input[type=file]").setInputFiles({
      name: "test.xlsx",
      mimeType: "application/octet-stream",
      buffer: data,
    });
    await click("确认导入");
    await p.getByText("开始今日任务", { exact: true }).waitFor();
    await click("刷题");
    await p.getByPlaceholder("搜索题号、内容").fill("请解释");
    await click("智能记忆");
    await p.locator(".front").waitFor();
    assert.equal(await p.locator("textarea,article,.rail").count(), 0);
    await p.keyboard.press("Space");
    await p.locator("article").waitFor();
    await p.goBack();
    await p.getByText("练习范围").waitFor();
    assert.equal(
      await p.getByPlaceholder("搜索题号、内容").inputValue(),
      "请解释",
    );
    await p.goForward();
    await p.locator("article").waitFor();
    assert.equal(await p.locator(".rail button").count(), 3);
    const rail = await p.locator(".rail").boundingBox();
    assert.ok(rail.x > width * 0.62);
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    await p.waitForTimeout(300);
    await p.screenshot({ path: "test-results/recall-" + width + ".png" });
    await p.locator(".rail .forgotten").click();
    await p.getByText(/请解释概念 2/).waitFor();
    await p.reload();
    await p
      .locator(".hero .primary, section > button.solid")
      .filter({ hasText: /^继续/ })
      .first()
      .click();
    await p.getByText(/2 \/ 8/).waitFor();
    live = 1;
    await p.evaluate(async () => {
      const r = await navigator.serviceWorker.ready;
      await r.update();
    });
    await p.waitForFunction(
      async () => !!(await navigator.serviceWorker.ready).waiting,
    );
    assert.equal(await p.locator("dialog").count(), 0);
    await p.locator(".front").click();
    await p.locator(".rail .fuzzy").click();
    await p.getByText(/请解释概念 3/).waitFor();
    await click("首页");
    await p.waitForSelector("dialog[open]");
    await p.waitForTimeout(300);
    const rect = await p.locator("dialog").boundingBox();
    if (width > 820)
      assert.ok(
        Math.abs(width - rect.x - rect.width - 24) < 2 &&
          Math.abs(850 - rect.y - rect.height - 24) < 2,
      );
    else assert.ok(Math.abs(rect.y + rect.height / 2 - 425) < 2);
    await click("稍后更新");
    await click("我的");
    await click("查看更新");
    await p.locator("dialog button.solid").click();
    await p.waitForFunction(
      () =>
        !document.querySelector("dialog") &&
        document.querySelector(".brand") &&
        document.querySelector("h1")?.innerText === "继续学习",
    );
    await click("我的");
    await p.locator(".about-panel summary").click();
    await p.getByText(/当前版本 \d+\.\d+\.\d+（b333333）/).waitFor();
    const tabs = p.locator(".theme-tabs button");
    const idle = () =>
      p.waitForFunction(() => !document.documentElement.dataset.themeFx);
    for (const index of [0, 1]) {
      await tabs.nth(index).click({ position: { x: 6, y: 12 } });
      await p.waitForSelector(index ? "html.dark" : "html:not(.dark)");
      const start = await p.evaluate(() => {
        const root = document.documentElement;
        const value = (k) =>
          parseFloat(root.style.getPropertyValue("--theme-" + k));
        return {
          shape: root.dataset.themeShape,
          x: value("left") - value("radius"),
          edge: value("feather"),
        };
      });
      assert.equal(start.shape, "rect");
      assert.ok(
        width < 600
          ? start.edge >= 40 && start.edge <= 60
          : start.edge >= 80 && start.edge <= 100,
      );
      const box = await tabs.nth(index).boundingBox();
      assert.ok(Math.abs(start.x - box.x) < 2);
      await p.waitForFunction(() =>
        document
          .getAnimations()
          .some((a) => a.animationName === "reveal-theme"),
      );
      const mask = await p.evaluate(
        (i) =>
          getComputedStyle(
            document.documentElement,
            i ? "::view-transition-new(root)" : "::view-transition-old(root)",
          ).maskImage,
        index,
      );
      assert.deepEqual(
        await p.evaluate(() =>
          [".theme-tabs", ".theme-cycle", ".theme-status"].map(
            (selector) =>
              getComputedStyle(document.querySelector(selector))
                .viewTransitionName,
          ),
        ),
        ["none", "none", "none"],
      );
      assert.equal(await p.locator(".theme-status").textContent(), "");
      assert.ok(mask.includes("data:image/svg+xml"));
      await idle();
      await p
        .locator(".theme-status")
        .filter({ hasText: index ? "已切换至夜间" : "已切换至白天" })
        .waitFor();
      assert.equal(await tabs.nth(index).getAttribute("aria-pressed"), "true");
    }
    await tabs.nth(2).click();
    await p.emulateMedia({ colorScheme: "light" });
    await p.waitForSelector("html[data-theme-fx=fade]");
    await idle();
    const motion = p.locator(".theme-motion input");
    await motion.uncheck();
    await tabs.nth(1).click();
    await p.waitForSelector("html.dark:not([data-theme-fx])");
    await motion.check();
    await click("首页");
    await p
      .locator(".hero .primary, section > button.solid")
      .filter({ hasText: /^继续/ })
      .first()
      .click();
    await p.getByText(/3 \/ 9/).waitFor();
    await p.locator(".front").click();
    await p.keyboard.press("1");
    await p.getByText(/请解释概念 4/).waitFor();
    p.once("dialog", (d) => d.accept());
    await click("结束练习");
    await p.getByText(/累计 3 次作答/).waitFor();
    await p.getByText("学习记录", { exact: true }).first().click();
    await p.getByText(/最近 100 条记录/).waitFor();
    await click("关闭记录");
    await click("首页");
    await click("模拟考试");
    await p.getByText("提前交卷").waitFor();
    const examIndex = await p.evaluate(() => history.state.index);
    let prompts = 0;
    p.on("dialog", (d) => (++prompts === 1 ? d.dismiss() : d.accept()));
    await p.goBack();
    await p.waitForFunction(
      (i) =>
        history.state.index === i &&
        document.body.innerText.includes("提前交卷"),
      examIndex,
    );
    await p.waitForTimeout(150);
    assert.equal(prompts, 1);
    await p.goBack();
    await p
      .locator(".hero .primary, section > button.solid")
      .filter({ hasText: /^继续/ })
      .first()
      .click();
    assert.equal(prompts, 2);
    for (let i = 0; i < 6; i++) await click("已回忆，下一题");
    await click("交卷并自评");
    await p.locator(".front").click();
    await p.locator(".rail .known").click();
    await p.getByText(/2 \/ 7/).waitFor();
    assert.deepEqual(errors, []);
    console.log(width, "theme, recall, queue, update, resume passed");
    await p.close();
  }
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(-550));
  throw e;
} finally {
  await browser.close();
  server.close();
}
