import { preview } from "vite";
import { chromium } from "@playwright/test";
import { workbook } from "../src/book.js";
import assert from "node:assert/strict";
const server = await preview({ preview: { port: 24995, host: "127.0.0.1" } });
const b = await chromium.launch({ channel: "msedge" });
try {
  for (const width of [360, 390, 430, 1280]) {
    const p = await b.newPage({
      viewport: { width, height: 800 },
      isMobile: width < 600,
      hasTouch: width < 600,
      colorScheme: width === 390 || width === 1280 ? "dark" : "light",
    });
    p.setDefaultTimeout(5000);
    await p.addInitScript(() =>
      localStorage.setItem("praxis-practice", JSON.stringify({ delay: 300 })),
    );
    await p.goto(server.resolvedUrls.local[0]);
    const rows = ["单选题", "多选题", "判断题", "单选题"].map((type, i) => [
      String(i + 1),
      "练习",
      type,
      "试题" + (i + 1),
      ...(i === 2 ? Array(8).fill("") : ["甲", "乙", "丙", "", "", "", "", ""]),
      ["A", "AC", "正确", "B"][i],
      "解析",
    ]);
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles({
        name: "练习.xlsx",
        mimeType: "application/octet-stream",
        buffer: Buffer.from(await workbook(["反馈"], rows)),
      });
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    await click("确认导入");
    await p.locator(".hero .primary").click();
    const options = p.locator(".question-card .option");
    const choose = (i) =>
      width < 600 ? options.nth(i).tap() : options.nth(i).click();
    await options.first().waitFor();
    await p.evaluate(() => {
      window.samples = [];
      function inspect() {
        const opt = document.querySelector(".question-card .option");
        if (opt) {
          const style = getComputedStyle(opt);
          window.samples.push([
            performance.now(),
            document.querySelector(".stem").innerText,
            !!opt.querySelector(".verdict svg"),
            style.borderTopColor,
            style.backgroundColor,
            opt.getAnimations().map((a) => a.transitionProperty),
          ]);
        }
        requestAnimationFrame(inspect);
      }
      inspect();
    });
    await choose(0);
    await p.getByText("试题2", { exact: true }).waitFor();
    await p.waitForFunction(() => window.samples.some((x) => x[1] === "试题2"));
    const frames = await p.evaluate(() => window.samples);
    const good = frames.filter((x) => x[1] === "试题1" && x[2]);
    assert.ok(good.length);
    const next = frames.find((x) => x[1] === "试题2");
    assert.ok(next && next[0] - good[0][0] >= 285);
    for (const x of good) {
      assert.deepEqual(
        x.slice(3, 5),
        width === 390 || width === 1280
          ? ["rgb(97, 191, 143)", "rgb(22, 61, 50)"]
          : ["rgb(33, 134, 78)", "rgb(220, 252, 231)"],
      );
      assert.ok(x[5].every((k) => k === "transform"));
    }
    assert.deepEqual(next.slice(2, 4), frames[0].slice(2, 4));
    // Desktop keeps the pointer over the replacement button.
    const hover = await options
      .first()
      .evaluate(
        (el) => el.matches(":hover") && matchMedia("(hover:hover)").matches,
      );
    if (hover) {
      await p.mouse.move(0, 0);
      assert.equal(
        await options
          .first()
          .evaluate((el) => getComputedStyle(el).backgroundColor),
        frames[0][4],
      );
    } else assert.equal(next[4], frames[0][4]);
    await choose(0);
    await choose(1);
    await click("提交答案");
    for (const cls of ["good", "bad", "missed"])
      await p.locator(".option." + cls + " .verdict").waitFor();
    const colors = await options.evaluateAll((items) =>
      items.map((el) => getComputedStyle(el).backgroundColor),
    );
    assert.equal(new Set(colors).size, 3);
    assert.ok(!colors.includes("rgba(0, 0, 0, 0)"));
    await click("下一题");
    await choose(0);
    await p.locator(".option.good").waitFor();
    await p.getByText("试题4", { exact: true }).waitFor();
    await choose(0);
    await p.locator(".option.bad").waitFor();
    await p.locator(".option.good").waitFor();
    console.log(
      width,
      good.length,
      "correct frames, clean next question, multiple choice and judgment passed",
    );
    await p.close();
  }
} finally {
  await b.close();
  server.httpServer.close();
}
