import { parse } from "../src/import.js";
import { readFile } from "node:fs/promises";
import { preview } from "vite";
import { chromium } from "@playwright/test";
import { workbook } from "../src/book.js";
import assert from "node:assert/strict";
const server = await preview({ preview: { port: 24839, host: "127.0.0.1" } });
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
    const rows = ["单选题", "简答题", "单选题"].map((type, i) => [
      String(i + 1),
      "第一章",
      type,
      "练习题 " + (i + 1),
      ...(i === 1 ? Array(8).fill("") : ["甲", "乙", "丙", "", "", "", "", ""]),
      ["A", "参考内容", "A"][i],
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

    await main.click();
    await p.locator(".option").nth(1).click();
    await p.locator(".question-card aside").waitFor();
    const mark = p.locator(".choice-actions button[aria-pressed]");
    await mark.click();
    await p.locator(".choice-actions [aria-pressed=true]").waitFor();
    await mark.click();
    await p.locator(".choice-actions [aria-pressed=false]").waitFor();
    await mark.click();
    await p.locator(".choice-actions [aria-pressed=true]").waitFor();
    await click("添加备注");
    const note = "注意单位\n重新计算";
    await p.locator(".personal textarea").fill(note);
    await click("完成");
    await back();
    const book = () =>
      p.locator(".steps section").filter({ hasText: "错题" }).click();
    await book();
    const item = p.locator(".entry .list");
    await item.click();
    assert.equal(await p.locator(".personal p").innerText(), note);
    await p.reload();
    await book();
    await p.locator(".book-tabs button").last().click();
    await item.click();
    assert.equal(await p.locator(".personal p").innerText(), note);
    await click("移出模糊题集");
    await p.getByText(/当前题库暂无模糊题/).waitFor();
    await p.locator(".book-tabs button").first().click();
    await p.locator(".wrong-book input[type=search]").fill("重新");
    await item.click();
    assert.equal(await p.locator(".personal p").innerText(), note);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.SNAP)
      await p.screenshot({
        path: process.env.TEMP + "/praxis" + width + ".png",
      });
    let file;
    await click("编辑备注");
    await p.locator(".personal textarea").fill("修改关键词");
    await p.getByText(/个人备注 · 已保存/).waitFor();
    await p.locator(".personal textarea").fill(note);
    await click("完成");
    await p.locator(".personal p").filter({ hasText: "重新" }).waitFor();
    for (const fmt of ["Excel", "Praxis 题库", "Excel"]) {
      await click("导出");
      await click(fmt);
      if (file)
        await p
          .locator(".wrong-export label")
          .filter({ hasText: "包含个人备注" })
          .click();
      const ready = p.waitForEvent("download");
      await click("导出 1 道题");
      const download = await ready;
      const data = await parse(await readFile(await download.path()));
      assert.equal(data.qs.length, 1);
      assert.deepEqual(data.errors, []);
      assert.equal(data.qs[0].personal, file ? undefined : note);
      if (fmt === "Praxis 题库")
        file = {
          name: download.suggestedFilename(),
          mimeType: "application/octet-stream",
          buffer: await readFile(await download.path()),
        };
      assert.equal(data.qs[0].a, "A");
    }
    await click("开始训练");
    await p.locator(".question-top").waitFor();
    await back();
    await click("移出错题集");
    await p.getByText(/当前题库暂无错题/).waitFor();
    await click("题库");
    await p.locator("input[type=file]").first().setInputFiles(file);
    await click("确认导入");
    await main.waitFor();
    await click("刷题");
    await p.locator(".browse-item [aria-label=题目备注]").first().click();
    assert.equal(await p.locator(".personal p").innerText(), note);
    await click("编辑备注");
    await p.locator(".personal textarea").fill("");
    await click("完成");
    await p.getByText("添加备注", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      width,
      "wrong book, notes, reload, export, train and remove ok",
    );
    await p.close();
  }
} finally {
  await b.close();
  server.httpServer.close();
}
