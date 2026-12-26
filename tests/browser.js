import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { workbook } from "../src/book.js";
import { rows } from "./core.test.js";
import assert from "node:assert/strict";
const server = await preview({
  preview: { host: "127.0.0.1", port: process.env.GITEE ? 23518 : 23519 },
});
const browser = await chromium.launch({ channel: "msedge" });
const files = new Map();
let stress = false,
  inflight = 0,
  peak = 0;
let interrupt = "",
  reached,
  heads = false,
  requests = 0;
const manifest = "praxis-v3/manifest.json";
const index = () =>
  JSON.parse(Buffer.from(files.get(manifest).content, "base64"));
async function interrupted(stage) {
  interrupt = stage;
  const hit = new Promise((resolve) => {
    reached = resolve;
  });
  const running = sync();
  await Promise.race([
    hit,
    running.then(() => {
      throw Error("未触发中断");
    }),
  ]);
  const previous = index();
  if (stage === "write") await p.locator("button.cloud").click();
  else await click("停止同步");
  await click("继续同步");
  await running;
  assert.deepEqual(index(), previous);
  console.log(stage, "cancel/resume ok");
}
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
    requests++;
    if (stress && req.method() === "GET" && key?.includes("/objects/")) {
      peak = Math.max(peak, ++inflight);
      await wait(190);
      inflight--;
    }
    if (heads && req.url().includes("/branches/main"))
      json = { commit: { sha: String(seq).padStart(40, "0") } };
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
    if (
      (interrupt === "write" &&
        key === manifest &&
        req.method() !== "GET" &&
        status === 200 &&
        index().blocks.length) ||
      (interrupt === "read" &&
        key?.includes("/objects/") &&
        req.method() === "GET")
    ) {
      interrupt = "";
      reached();
      return;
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
    await click("绑定并同步");
  } else {
    // The previous success is still visible while the local permission check runs.
    const started = p.context().waitForEvent("request", {
      predicate: (req) => /\/branches\/main/.test(req.url()),
      timeout: 8000,
    });
    await p.locator("button.cloud").click();
    await started;
  }
  await p.locator("button.cloud[data-state=ok]").waitFor();
  await p.locator("button.cloud[data-board-busy]").waitFor({ state: "hidden" });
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
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const h = createHash("sha256").update(png).digest("hex");
  const illustrated = structuredClone(rows);
  illustrated[0][3] += "[[图:" + h + "]]";
  illustrated[0][13] = "[[图:" + h + "]]";
  await p.locator("input[type=file]").setInputFiles({
    name: "test.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(
      await workbook(["综合测试"], illustrated, {
        [h]: new Blob([png], { type: "image/png" }),
      }),
    ),
  });
  await p.getByText("确认导入").waitFor();
  await p.goBack();
  await p.getByText("确认导入").waitFor({ state: "hidden" });
  await p.goForward();
  await click("确认导入");
  await click("顺序练习");
  await p.locator(".option").nth(1).click();
  await click("下一题");
  await p.getByText(/2 \/ 5/).waitFor();
  await p.reload();
  await p
    .locator(".hero .primary, section > button.solid")
    .filter({ hasText: /^继续/ })
    .first()
    .click();
  await p.getByText(/2 \/ 5/).waitFor();
  p.once("dialog", (d) => d.accept());
  await click("结束练习");
  await p.getByText(/累计 1 次作答/).waitFor();
  await interrupted("write");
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
  await click("仓库首页展示");
  await p.getByText(/仓库首页更新待重试/).waitFor();
  boardError = false;
  await sync();
  assert.ok(!readme().includes("我的说明"));
  console.log("uploaded", files.size);
  assert.equal(
    [...files.keys()].filter((k) => k.startsWith("praxis-v3/media/")).length,
    1,
  );
  const b = (p = await open(390));
  await interrupted("read");
  await p.getByText("综合测试", { exact: true }).last().waitFor();
  assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await click("顺序练习");
  await p.locator(".question-card .picture img").waitFor();
  await p.locator(".option").first().click();
  p.once("dialog", (d) => d.accept());
  await click("结束练习");
  await p.getByText(/累计 2 次作答/).waitFor();
  await sync();
  p = a;
  await sync();
  await click("统计");
  await p.getByText(/累计 2 次作答/).waitFor();
  assert.equal(conflict, false);
  heads = true;
  await sync();
  requests = 0;
  await sync();
  assert.equal(requests, 2);
  heads = false;
  console.log("unchanged sync only 2 requests");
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
  assert.equal(
    JSON.parse(
      gunzipSync(await (await import("node:fs/promises")).readFile(path)),
    ).media[h],
    png.toString("base64"),
  );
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
  await p.locator("button.cloud[data-board-busy]").waitFor({ state: "hidden" });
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
  await p.locator("button.cloud[data-board-busy]").waitFor({ state: "hidden" });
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
  await p.locator("button.cloud[data-board-busy]").waitFor({ state: "hidden" });
  assert.deepEqual(await inspectCredentials(), ["password", null]);
  await p.reload();
  await p.locator("dialog input").fill("example-1234");
  await click("解锁并同步");
  await settings();
  await p.locator("button.cloud[data-state=ok]").waitFor();
  await p.locator("button.cloud[data-board-busy]").waitFor({ state: "hidden" });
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
  assert.ok(
    await p
      .locator(".transfer")
      .getByLabel(/在仓库首页展示学习进度/)
      .isChecked(),
  );
  await click("确认绑定并同步");
  await p.locator("button.cloud[data-state=ok]").waitFor();
  await p.locator("button.cloud[data-board-busy]").waitFor({ state: "hidden" });
  await click("首页");
  await p.getByText("综合测试", { exact: true }).last().waitFor();
  assert.deepEqual(await inspectCredentials(), [null, null]);
  console.log("encrypted cross-context transfer passed");
  // Isolate the per-client concurrency measurement from other tabs' auto-sync.
  for (const ctx of browser.contexts())
    if (ctx !== p.context()) await ctx.close();
  // A second device adds 4096 settings events in 16 independent objects.
  const remote = index(),
    pathFor = (h) => "praxis-v3/objects/" + h.slice(0, 2) + "/" + h + ".gz.txt";
  const first = files.get(pathFor(remote.blocks[0]));
  const bank = JSON.parse(
    gunzipSync(
      Buffer.from(Buffer.from(first.content, "base64").toString(), "base64"),
    ),
  ).find((e) => e.type === "bank");
  const file = (text) => ({
    sha: String(++seq),
    type: "file",
    content: Buffer.from(text).toString("base64"),
  });
  for (let i = 0; i < 16; i++) {
    const raw = JSON.stringify(
      Array.from({ length: 256 }, (_, j) => ({
        b: bank.b,
        type: "plan",
        id: "test-" + i + "-" + j,
        time: Date.now() + i * 256 + j,
        plan: { daily: 30, review: 15 },
      })),
    );
    const hash = createHash("sha256").update(raw).digest("hex");
    files.set(pathFor(hash), file(gzipSync(raw).toString("base64")));
    remote.blocks.push(hash);
  }
  files.set(manifest, file(JSON.stringify(remote)));
  stress = true;
  const started = performance.now();
  await sync();
  console.log(
    "4096 events sync including UI (ms)",
    Math.round(performance.now() - started),
  );
  assert.ok(
    peak >= 2 && peak <= (process.env.GITEE ? 4 : 8),
    "peak reads " + peak,
  );
  const countStress = await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(
          localStorage.getItem("praxis-active") || "praxis-v3",
        );
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const count = db
            .transaction("events")
            .objectStore("events")
            .count(IDBKeyRange.bound("test-", "test-~"));
          count.onsuccess = () => {
            resolve(count.result);
            db.close();
          };
        };
      }),
  );
  assert.equal(countStress, 4096);
  console.log("4096 events merged, peak parallel reads", peak);
  console.log("browser sync, cross-device queue and backup ok");
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(0, 390), e.stack);
  throw e;
} finally {
  await browser.close();
  await server.close();
}
