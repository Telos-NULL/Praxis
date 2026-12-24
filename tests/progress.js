import { preview } from "vite";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parse } from "../src/import.js";
import { duplicates, marking, coverage } from "../src/practice.js";
const file = "public/banks/Praxis_毛概（2023版）960题.xlsx";
const { qs } = await parse(await readFile(file));
const groups = duplicates(qs);
assert.equal(groups.aliases.length, 39);
assert.equal(coverage(956, 960), 99.5);
assert.equal(marking("ACD", "ABC").category, "混合");
const server = await preview({ preview: { host: "127.0.0.1", port: 24801 } });
const browser = await chromium.launch({ channel: "msedge" });
try {
  for (const merged of [false, true]) {
    const p = await browser.newPage({
      viewport: { width: 390, height: 800 },
      hasTouch: true,
      isMobile: true,
      colorScheme: "dark",
    });
    p.setDefaultTimeout(6500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    await p.goto(server.resolvedUrls.local[0]);
    await p.locator("input[type=file]").setInputFiles(file);
    const toggle = p.getByLabel(/合并完全重复题目/);
    await toggle.waitFor();
    if (!merged) await toggle.uncheck();
    await click("确认导入");
    const items = qs.filter(
      (q) => !merged || !new Map(groups.aliases).has(q.id),
    );
    await p.getByText("开始今日任务", { exact: true }).waitFor();
    await click("顺序练习");
    await p.locator(".option").first().waitFor();
    const play = async (from, until) =>
      p.evaluate(
        async ({ from, until, answers }) => {
          const wait = async (fn) => {
            for (let i = 0; i < 1200; i++) {
              if (fn()) return;
              await new Promise((r) => setTimeout(r, 4));
            }
            throw Error(document.body.innerText.slice(-260));
          };
          const button = (t) =>
            Array.from(
              document.querySelectorAll(".question-card button:enabled"),
            ).find((b) => b.textContent.trim() === t);
          for (let i = from; i < until; i++) {
            await wait(
              () =>
                document.querySelector(".question-card progress")?.value ===
                i + 1,
            );
            const opts = document.querySelectorAll(".option");
            for (const letter of answers[i])
              opts[letter.charCodeAt(0) - 65].click();
            if (answers[i].length > 1) {
              await wait(() => button("提交答案"));
              button("提交答案").click();
            }
            const title = i === answers.length - 1 ? "完成练习" : "下一题";
            await wait(() => button(title));
            if (
              !document.querySelector("aside")?.textContent.includes("回答正确")
            )
              throw Error("incorrect " + i);
            button(title).click();
          }
        },
        { from, until, answers: items.map((x) => x.a) },
      );
    await play(0, items.length - 4);
    await p.goBack();
    await p.locator(".ring").waitFor();
    assert.equal(await p.locator(".ring strong").innerText(), "99.5%");
    await p.reload();
    await p
      .locator(".hero .primary, section > button.solid")
      .filter({ hasText: /^继续/ })
      .first()
      .click();
    await play(items.length - 4, items.length);
    await p.getByText("本轮已全部完成", { exact: false }).waitFor();
    await click("首页");
    assert.equal(await p.locator(".ring strong").innerText(), "100%");
    await click("题库");
    await click("重复题检查" + (merged ? " · 已开启合并" : ""));
    p.once("dialog", (d) => d.accept());
    await click(merged ? "恢复原题练习" : "合并完全重复题目");
    await p
      .getByText(merged ? "合并完全重复题目" : "恢复原题练习", { exact: true })
      .waitFor();
    await click("首页");
    await p.getByText(merged ? /921 \/ 960/ : /921 \/ 921/).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      items.length,
      "complete, four remaining, resume, merge toggle verified",
    );
    await p.close();
  }
} finally {
  await browser.close();
  await server.close();
}
