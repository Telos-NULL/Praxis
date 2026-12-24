import { chromium } from "@playwright/test";
import { preview } from "vite";
import assert from "node:assert/strict";
import { workbook, kinds } from "../src/book.js";
const server = await preview({ preview: { host: "127.0.0.1", port: 24568 } });
const b = await chromium.launch({ channel: "msedge" });
try {
  for (const width of [1280, 390]) {
    const p = await b.newPage({
      viewport: { width, height: 820 },
      hasTouch: width < 700,
      isMobile: width < 700,
      colorScheme: width < 700 ? "dark" : "light",
    });
    p.setDefaultTimeout(4500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(server.resolvedUrls.local[0]);
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    const trigger = (t) =>
      p.locator('button.trigger[aria-label^="' + t + '"]').first();
    const options = p.getByRole("option");
    const closed = () =>
      p.locator(".picker-panel").waitFor({ state: "detached" });
    const pick = async (t) => {
      await options.filter({ hasText: t }).first().click();
      await closed();
    };
    const long = "毛泽东思想和中国特色社会主义理论体系概论（2023版）";
    const upload = async (i) => {
      const rows = [
        [
          "1",
          "导论",
          kinds[0],
          "测试一",
          "甲",
          "乙",
          ...Array(6).fill(""),
          "A",
          "",
        ],
        [
          "2",
          "第一章 " + long,
          kinds[2],
          "测试二",
          ...Array(8).fill(""),
          "正确",
          "",
        ],
      ];
      await p
        .locator("input[type=file]")
        .first()
        .setInputFiles({
          name: "bank.xlsx",
          mimeType: "application/octet-stream",
          buffer: Buffer.from(
            await workbook(
              [i === 1 ? long : "课程" + i, i === 1 ? "毛概" : "科目" + i],
              rows,
            ),
          ),
        });
      await p.getByText("确认导入", { exact: true }).waitFor();
    };
    const commit = async () => {
      await click("确认导入");
      await p.getByText("开始今日任务", { exact: true }).waitFor();
    };
    for (let i = 1; i <= 6; i++) {
      if (i > 1) await click("题库");
      await upload(i);
      await commit();
      if (i === 1)
        assert.equal(
          await p.locator(".subject span.trigger").innerText(),
          "毛概",
        );
    }
    await trigger("切换题库").click();
    const search = p.getByPlaceholder("搜索题库");
    await search.fill("毛概");
    assert.equal(await options.count(), 1);
    await p.keyboard.press("Enter");
    await closed();
    await p.locator('.subject button[title="' + long + '"]').waitFor();
    await click("刷题");
    await trigger("章节").click();
    await options.first().waitFor();
    await p.waitForTimeout(250);
    if (process.env.SHOT)
      await p.screenshot({ path: "test-results/menu" + width + ".png" });
    await p.goBack();
    await closed();
    await trigger("章节").click();
    if (width < 700) {
      await p.locator(".handle").evaluate(async (el) => {
        await Promise.all(
          el
            .closest("dialog")
            .getAnimations()
            .map((a) => a.finished),
        );
      });
      const h = await p.locator(".handle").boundingBox();
      const cd = await p.context().newCDPSession(p);
      for (const [type, dy] of [
        ["touchStart", 10],
        ["touchMove", 50],
        ["touchMove", 100],
        ["touchEnd", 100],
      ]) {
        await cd.send("Input.dispatchTouchEvent", {
          type,
          touchPoints:
            type === "touchEnd" ? [] : [{ x: h.x + 42, y: h.y + dy }],
        });
      }
      await closed();
      await trigger("章节").click();
    }
    await pick("导论");
    await trigger("题型").click();
    await options.first().waitFor();
    assert.match(await options.nth(1).innerText(), /1 题/);
    assert.match(await options.nth(3).innerText(), /0 题/);
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
    await closed();
    await p.getByText("匹配 1 道题").waitFor();
    await trigger("题型").click();
    await p.keyboard.press("Escape");
    await closed();
    await click("题库");
    await upload(1);
    await trigger("导入方式").click();
    await pick("追加");
    await trigger("目标题库").click();
    await pick(long);
    p.once("dialog", (d) => d.accept());
    await commit();
    await click("题库");
    await trigger("历史版本").click();
    await options.first().waitFor();
    assert.ok((await options.count()) > 1);
    const prompt = p.waitForEvent("dialog");
    await options.last().click();
    await (await prompt).dismiss();
    await closed();
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log(
      width,
      "six menus, filters, search, back, keyboard and version confirmation passed",
    );
    await p.close();
  }
} finally {
  await b.close();
  await server.close();
}
