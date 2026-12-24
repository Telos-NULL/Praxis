import { chromium } from "@playwright/test";
import { preview } from "vite";
import { workbook } from "../src/book.js";
import { rows } from "./core.test.js";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 23519 } });
const browser = await chromium.launch({ channel: "msedge" });
const files = new Map();
let boardError = false,
  isPublic = false;
let seq = 0,
  p,
  conflict = true;
async function open(width) {
  const ctx = await browser.newContext({
    viewport: { width, height: 850 },
    serviceWorkers: "block",
  });
  await ctx.route(/https:\/\/(api.github.com|gitee.com)\//, async (r) => {
    const req = r.request(),
      key = new URL(req.url()).pathname.split("/contents/")[1];
    let status = 200,
      json = { id: 12, private: !isPublic, default_branch: "main" };
    if (req.url().includes("/branches?")) json = [{ name: "main" }];
    if (key) {
      const old = files.get(key);
      if (req.method() === "GET") {
        if (old) json = old;
        else status = 404;
      } else {
        const b = req.postDataJSON();
        if (key === "README.md" && boardError) status = 403;
        else if (key.endsWith("manifest.json") && conflict) {
          conflict = false;
          status = 409;
        } else if (b.sha !== old?.sha) status = 409;
        else {
          const f = { sha: String(++seq), content: b.content, type: "file" };
          files.set(key, f);
          json = { content: f };
        }
      }
    }
    await r.fulfill({ status, json });
  });
  const a = await ctx.newPage();
  a.setDefaultTimeout(8000);
  a.on("pageerror", (e) => console.error(e.message));
  a.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 100));
  });
  await a.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value) => (window.copied = value) },
    }),
  );
  await a.goto(server.resolvedUrls.local[0]);
  await a.waitForSelector("h1");
  return a;
}
const click = (t) => p.getByText(t, { exact: true }).first().click();
async function settings() {
  await click("我的");
  const toggle = p.locator("#cloud > .sync-toggle");
  if ((await toggle.getAttribute("aria-expanded")) === "false")
    await toggle.click();
}
async function sync() {
  await settings();
  await p.locator(".guide-head").click();
  await p.locator(".guide-expand").evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished));
  });
  await p.locator(".guide-switch button").last().click();
  await p.getByText("创建细粒度令牌", { exact: true }).first().waitFor();
  await p.locator(".guide-body summary").first().click();
  await p.locator(".guide-body li button").click();
  assert.equal(await p.evaluate(() => window.copied), "Praxis-Data");
  if (process.env.SHOT) {
    await p
      .locator(".guide-head")
      .evaluate((el) => el.scrollIntoView({ block: "start" }));
    await p.screenshot({
      path: "test-results/guide-" + p.viewportSize().width + ".png",
    });
  }
  assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.locator(".guide-head").click();
  if (await p.locator("#cloud .form input").count()) {
    await p
      .locator("#cloud .form input")
      .first()
      .fill(
        "https://" +
          (process.env.GITEE ? "gitee" : "github") +
          ".com/test/data",
      );
    await p
      .getByLabel("仓库访问令牌", { exact: true })
      .fill(process.env.GITEE ? "test" : "github_pat_test");
    const start = seq;
    await click("绑定并同步");
    await p.locator("dialog.bind-dialog").waitFor();
    assert.equal(seq, start);

    await click("确认绑定并同步");
  } else await p.locator("button.cloud").click();
  await p.locator("button.cloud[data-state=ok]").waitFor();
  await p.waitForFunction(
    () =>
      document.body.innerText.includes("已同步") &&
      !document.querySelector("#cloud fieldset")?.disabled,
  );
  await click("首页");
}
try {
  const a = (p = await open(1180));
  if (process.env.SHOT) await p.screenshot({ path: "test-results/home.png" });
  await p.locator("input[type=file]").setInputFiles({
    name: "test.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(await workbook(["综合测试"], rows)),
  });
  await p.getByText("确认导入").waitFor();
  await p.goBack();
  await p.getByText("确认导入").waitFor({ state: "hidden" });
  await p.goForward();
  await click("确认导入");
  await click("顺序练习");
  await p.locator(".option").nth(1).click();
  await click("下一题");
  await p.reload();
  await p
    .locator(".hero .primary, section > button.solid")
    .filter({ hasText: /^继续/ })
    .first()
    .click();
  await p.getByText(/2 \/ 5/).waitFor();
  await click("结束练习");
  await p.getByText(/累计 1 次作答/).waitFor();
  await sync();
  const readme = () =>
    Buffer.from(files.get("README.md").content, "base64").toString();
  assert.match(readme(), /综合测试/);
  assert.ok(!readme().includes("一加一"));
  await click("统计");
  await click("我的");
  await p.locator(".sync-toggle").click();
  await p.locator(".guide-head").click();
  await p.goBack();
  await p.locator('.guide-head[aria-expanded="false"]').waitFor();
  await p.goBack();
  await p.locator('.sync-toggle[aria-expanded="false"]').waitFor();
  await p.goBack();
  await p.getByText(/累计 1 次作答/).waitFor();
  const count = seq;
  await sync();
  assert.equal(seq, count);
  files.set("README.md", {
    content: Buffer.from("我的说明").toString("base64"),
    sha: "edited",
    type: "file",
  });
  boardError = true;
  await sync();
  assert.equal(readme(), "我的说明");
  await settings();
  await click("个人仓库学习看板");
  await p.getByText(/看板待重试/).waitFor();
  boardError = false;
  await sync();
  assert.ok(!readme().includes("我的说明"));
  console.log("uploaded", files.size);
  const b = (p = await open(390));
  await sync();
  await p.getByText("综合测试", { exact: true }).last().waitFor();
  assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await click("顺序练习");
  await p.locator(".option").first().click();
  await click("结束练习");
  await p.getByText(/累计 2 次作答/).waitFor();
  await sync();
  p = a;
  await sync();
  await click("统计");
  await p.getByText(/累计 2 次作答/).waitFor();
  assert.equal(conflict, false);
  const before = seq;
  files.delete("README.md");
  isPublic = true;
  await click("我的");
  await p.locator("button.cloud").click();
  await p
    .locator("#cloud .bad")
    .filter({ hasText: /公共|公开/ })
    .first()
    .waitFor();
  assert.equal(seq, before);
  assert.ok(!files.has("README.md"));
  isPublic = false;
  await sync();
  await click("我的");
  const download = p.waitForEvent("download");
  await click("导出完整备份");
  const path = await (await download).path();
  p = await open(390);
  p.on("dialog", (d) => d.accept());
  await click("我的");
  await p.locator("input[type=file]").setInputFiles(path);
  await p.getByText("已恢复备份").waitFor();
  await click("统计");
  await p.getByText(/累计 2 次作答/).waitFor();
  p = a;
  await click("首页");
  await click("智能记忆");
  await p.locator(".option").first().waitFor();
  const beforeSync = await p.evaluate(() => history.state.index);
  const request = p.waitForRequest((r) => r.url().includes("/repos/"));
  await p.locator("button.cloud").click();
  await request;
  await p.locator("button.cloud[data-state=ok]").waitFor();
  assert.equal(await p.evaluate(() => history.state.index), beforeSync);
  await p.locator(".option").first().click();
  await click("下一题");
  await sync();
  p = b;
  await sync();
  await p
    .locator(".hero .study-mode")
    .filter({ hasText: "智能记忆" })
    .waitFor();
  await p.locator(".hero .primary").click();
  await p.getByText(/2 \/ 6/).waitFor();
  p = a;
  async function inspectCredentials() {
    return p.evaluate(async () => {
      const read = (req) =>
        new Promise((resolve, reject) => {
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      const db = await read(indexedDB.open("praxis-v3"));
      const store = db.transaction("settings").objectStore("settings");
      const [v, k] = await Promise.all(
        ["vault", "device-key"].map((n) => read(store.get(n))),
      );
      db.close();
      return [v?.mode ?? null, k?.extractable ?? null];
    });
  }
  await p.reload();
  await settings();
  await p.locator("button.cloud[data-state=ok]").waitFor();
  assert.deepEqual(await inspectCredentials(), ["device", false]);
  await p.getByLabel("记住访问令牌").uncheck();
  await p.getByText(/仅当前页面使用/).waitFor();
  await p.getByText(/仅本次授权/).waitFor();
  assert.deepEqual(await inspectCredentials(), [null, null]);
  await p.reload();
  await settings();
  await p.getByText(/未保存令牌/).waitFor();
  assert.equal(await p.locator("#cloud .form input").count(), 0);
  await p.getByLabel("记住访问令牌").check();
  await click("高级设置");
  await p.getByLabel(/使用本地密码/).check();
  await p.getByPlaceholder(/设置至少/).fill("example-1234");
  await p
    .getByLabel("仓库访问令牌", { exact: true })
    .fill(process.env.GITEE ? "test" : "github_pat_test");
  await click("保存并同步");
  await p.locator("button.cloud[data-state=ok]").waitFor();
  assert.deepEqual(await inspectCredentials(), ["password", null]);
  await p.reload();
  await p.locator("dialog input").fill("example-1234");
  await click("解锁并同步");
  await settings();
  await p.locator("button.cloud[data-state=ok]").waitFor();
  await click("仓库转移");
  await p
    .getByPlaceholder("转移密码（至少 12 个字符）")
    .fill("test-key-only-123");
  await p.getByPlaceholder("再次输入转移密码").fill("test-key-only-123");
  await click("生成加密转移密令");
  await click("复制密令");
  const ticket = await p.evaluate(() => window.copied);
  assert.ok(
    ticket.startsWith("PRAXIS-T1.") && !ticket.includes("github_pat_test"),
  );
  await p.goBack();
  await p.locator(".tool-sheet").waitFor({ state: "detached" });
  p = await open(390);
  await click("我的");
  await click("导入转移密令");
  await p.locator(".transfer textarea").fill(ticket);
  await p.getByPlaceholder("输入转移密码").fill("wrong password");
  await click("解密并验证仓库");
  await p.getByText("密码错误或密令已损坏").waitFor();
  await p.getByPlaceholder("输入转移密码").fill("test-key-only-123");
  await click("解密并验证仓库");
  await p.locator(".transfer").getByLabel("记住访问令牌").uncheck();
  await click("确认绑定并同步");
  await p.locator("button.cloud[data-state=ok]").waitFor();
  await click("首页");
  await p.getByText("综合测试", { exact: true }).last().waitFor();
  assert.deepEqual(await inspectCredentials(), [null, null]);
  console.log("encrypted cross-context transfer passed");
  console.log("browser sync, cross-device queue and backup ok");
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(0, 390), e.stack);
  throw e;
} finally {
  await browser.close();
  await server.close();
}
