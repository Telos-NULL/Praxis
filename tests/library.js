import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { preview } from "vite";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 24589 } });
const browser = await chromium.launch({ channel: "msedge" });
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 850 },
    hasTouch: true,
    isMobile: true,
    colorScheme: "dark",
  });
  p.setDefaultTimeout(6500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  let downloads = 0;
  p.on("request", (r) => {
    if (/banks\/.*\.xlsx/.test(r.url())) downloads++;
  });
  await p.goto(server.resolvedUrls.local[0]);
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await click("导入已有题库");
  await p.getByText(/960 题 · 9 章节/).waitFor();
  assert.equal(downloads, 0);
  await p.waitForTimeout(320);
  if (process.env.SHOT)
    await p.screenshot({ path: "test-results/library.png" });
  assert.equal(
    await p.locator(".library-item").filter({ hasText: /EDA/ }).count(),
    2,
  );
  await p
    .locator(".library-item")
    .filter({ hasText: /960 题/ })
    .getByText("导入", { exact: true })
    .click();
  await p.getByText(/共 960 题/).waitFor();
  await click("确认导入");
  await p.getByText("开始今日任务", { exact: true }).waitFor();
  assert.equal(downloads, 1);
  await click("题库");
  await click("导入已有题库");
  await p.getByText("已导入", { exact: true }).waitFor();
  await p.context().setOffline(true);
  await click("刷新");
  await p.getByText(/正在显示缓存列表/).waitFor();
  await p.goBack();
  await p.locator(".tool-sheet").waitFor({ state: "detached" });
  await p.context().setOffline(false);
  const index = JSON.parse(await readFile("dist/banks/index.json", "utf8"));
  const entry = index.banks.find((b) => b.shortName === "毛概（2023版）");
  const data = Buffer.concat([
    await readFile("dist/banks/" + entry.file),
    Buffer.from("new release"),
  ]);
  entry.hash = createHash("sha256").update(data).digest("hex");
  await p.route("**/banks/index.json", (r) => r.fulfill({ json: index }));
  await p.route(/banks\/.*\.xlsx/, (r) => r.fulfill({ body: data }));
  await click("导入已有题库");
  await click("更新题库");
  await p.getByText(/共 960 题/).waitFor();
  p.once("dialog", (d) => d.accept());
  await click("确认导入");
  await p.getByText("开始今日任务", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "960 questions imported, cached, offline and history checks passed",
  );
} finally {
  await browser.close();
  await server.close();
}
