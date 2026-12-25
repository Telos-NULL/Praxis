import { chromium } from "@playwright/test";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { port: 24777, host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "msedge" });
try {
  for (const platform of ["github", "gitee"]) {
    const gitee = platform === "gitee";
    for (const scenario of [
      "cancel",
      "temporary",
      "rejected",
      "denied",
      "missing",
      "limited",
      "write401",
      "committed401",
      "off",
      "empty",
      "custom",
      "only",
      "choose",
      "race",
      "retry",
      "public",
    ]) {
      const p = await browser.newPage({
        viewport: { width: gitee ? 390 : 1280, height: 850 },
        serviceWorkers: "block",
      });
      p.setDefaultTimeout(6500);
      let names =
        scenario === "custom"
          ? ["main"]
          : scenario === "only"
            ? ["master"]
            : scenario === "choose"
              ? ["a", "b"]
              : [];
      let probes = 0,
        branchLists = 0,
        writes = 0,
        first = true;
      const files = new Map(),
        sha = "a".repeat(40);
      await p.route(/https:\/\/(api.github.com|gitee.com)\//, async (r) => {
        const req = r.request(),
          path = new URL(req.url()).pathname.split("/repos/test/data")[1];
        const body = req.postDataJSON() || {};
        let status = 200,
          json = {
            id: 42,
            private: scenario !== "public",
            default_branch: "main",
          };
        if (!path) {
          probes++;
          const fail = {
            cancel: 401,
            temporary: probes === 1 ? 401 : 0,
            rejected: 401,
            denied: 403,
            missing: 404,
            limited: 429,
          }[scenario];
          if (fail)
            return r.fulfill({
              status: fail,
              json: { message: "sensitive-debug-data" },
            });
        }
        if (req.method() !== "GET") writes++;
        if (path === "/branches" && req.method() === "GET") {
          if (scenario === "race" && ++branchLists === 2) names = ["main"];
          json = names.map((name) => ({ name }));
          if (!names.length && !gitee) status = 409;
        } else if (path.startsWith("/branches/")) {
          if (!names.includes(path.slice(10))) status = 404;
          json = { commit: { sha } };
        } else if (path === "/git/refs" || path === "/branches") {
          assert.equal(
            gitee ? body.branch_name : body.ref,
            gitee ? "study" : "refs/heads/study",
          );
          assert.equal(gitee ? body.refs : body.sha, gitee ? "main" : sha);
          names.push("study");
        } else if (path.startsWith("/contents/")) {
          const key = path.slice(10);
          if (req.method() === "GET") {
            if (!files.has(key)) status = 404;
            else json = files.get(key);
          } else if (scenario === "write401" && first) {
            first = false;
            status = 401;
          } else if (scenario === "retry" && first) {
            status = 403;
            first = false;
          } else {
            if (!names.length) names.push(body.branch);
            assert.ok(names.includes(body.branch));
            if (key.endsWith("manifest.json"))
              assert.equal(
                JSON.parse(Buffer.from(body.content, "base64")).schema,
                3,
              );
            const f = {
              sha: String(writes),
              content: body.content,
              type: "file",
            };
            files.set(key, f);
            if (scenario === "committed401" && first) {
              status = 401;
              first = false;
            }
            json = { content: f };
          }
        }
        await r.fulfill({ json, status });
      });
      try {
        await p.goto(server.resolvedUrls.local[0]);
        const click = (t) => p.getByText(t, { exact: true }).first().click();
        await click("我的");
        await p.locator("#cloud>.sync-toggle").click();
        await p
          .getByLabel("仓库地址")
          .fill("https://" + platform + ".com/test/data");
        await p
          .getByLabel("仓库访问令牌")
          .fill(gitee ? "test" : "github_pat_test");
        if (scenario === "custom") {
          await click("高级设置");
          await p.getByPlaceholder("自动识别", { exact: true }).fill("study");
        }
        const homepage = p.getByLabel("在仓库首页展示学习进度");
        assert.ok(await homepage.isChecked());
        if (scenario === "off") await homepage.uncheck();
        await click("绑定并同步");
        if (scenario === "cancel") {
          await p
            .locator("#cloud button.solid")
            .filter({ hasText: "正在重新验证" })
            .first()
            .waitFor();
          await click("停止同步");
          await p.getByText("绑定并同步", { exact: true }).waitFor();
          assert.equal(writes, 0);
          continue;
        }
        if (scenario === "choose") {
          await p.getByRole("button", { name: /同步分支/ }).click();
          await click("b");
          await click("绑定并同步");
        }
        const dialog = p.locator("dialog.bind-dialog");
        if (["rejected", "denied", "missing", "limited"].includes(scenario)) {
          await click("查看错误详情");
          const detail = await p
            .locator("#cloud details")
            .filter({ hasText: "查看错误详情" })
            .innerText();
          assert.ok(
            detail.includes(
              "HTTP " +
                { rejected: 401, denied: 403, missing: 404, limited: 429 }[
                  scenario
                ],
            ),
          );
          assert.ok(!detail.includes("sensitive-debug-data"));
          assert.equal(probes, scenario === "rejected" ? 3 : 1);
          assert.equal(writes, 0);
          continue;
        }
        if (scenario === "public") {
          await dialog.waitFor();
          assert.equal(writes, 0);
          assert.ok(await dialog.locator(".solid").isDisabled());
          await dialog.locator("input").check();
          await click("确认绑定并同步");
        }
        if (scenario === "race") {
          await p
            .locator(".toast")
            .filter({ hasText: /仓库状态已变化/ })
            .waitFor();
          assert.equal(writes, 0);
          console.log(platform, scenario, "ok");
          continue;
        }
        if (scenario === "retry") {
          await p
            .locator(".toast")
            .filter({ hasText: /初始化未完成/ })
            .waitFor();
          await click("绑定并同步");
        }
        await p.locator("button.cloud[data-state=ok]").waitFor();
        await p
          .locator("button.cloud[data-board-busy]")
          .waitFor({ state: "hidden" });
        await p.locator("#cloud .sync-toggle[aria-expanded=false]").waitFor();
        if (scenario === "off") {
          await p.reload();
          await click("我的");
          await p.locator("#cloud>.sync-toggle").click();
          await click("仓库首页展示");
          assert.ok(!(await homepage.isChecked()));
        }
        if (scenario === "committed401") assert.equal(writes, 2);
        assert.ok(files.has("praxis-v3/manifest.json"));
        assert.equal(
          files.has("README.md"),
          !["public", "off"].includes(scenario),
        );
        assert.ok(
          await p.evaluate(() => document.body.scrollWidth <= innerWidth),
        );
      } catch (e) {
        console.log(
          platform,
          scenario,
          (await p.locator("body").innerText()).slice(0, 550),
        );
        throw e;
      } finally {
        await p.close();
      }
      console.log(platform, scenario, "ok");
    }
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
