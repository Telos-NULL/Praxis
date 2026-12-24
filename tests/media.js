import assert from "node:assert/strict";
import { workbook } from "../src/book.js";
import { parse, exportRows } from "../src/import.js";
import { tag, digest, packageBank } from "../src/assets.js";
import Zip from "../src/zip.js";
import { preview } from "vite";
import { chromium } from "@playwright/test";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const h = await digest(png),
  media = { [h]: new Blob([png], { type: "image/png" }) },
  meta = [
    "图文测试",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "3",
    "专题",
    ["第一组", "第二组"],
  ];
const qs = [
  {
    id: crypto.randomUUID(),
    n: "1",
    c: "第一组",
    k: 4,
    t: "开始" + tag(h) + "中间" + tag(h),
    a: tag(h),
    x: "解释",
    o: [],
  },
  {
    id: crypto.randomUUID(),
    n: "2",
    c: "第一组",
    k: 0,
    t: tag(h),
    o: [tag(h), "乙"],
    a: "A",
    ax: tag(h),
    x: tag(h),
  },
];
const data = await workbook(meta, exportRows(qs), media, qs);
for (const file of [data, await packageBank(Zip, meta, qs, media)]) {
  const parsed = await parse(file);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.qs, qs);
  assert.deepEqual(parsed.meta[10], meta[10]);
  assert.deepEqual(Object.keys(parsed.media), [h]);
}
console.log("XLSX and Praxis roundtrip ok");
const server = await preview({ preview: { host: "127.0.0.1", port: 23529 } }),
  browser = await chromium.launch({ channel: "msedge" });
let p;
try {
  for (const width of [390, 1280]) {
    p = await browser.newPage({
      viewport: { width, height: 840 },
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => {
      console.error(e);
      errors.push(e.message);
    });
    await p.goto(server.resolvedUrls.local[0]);
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    await click("新建题库");
    await p.getByPlaceholder("必填", { exact: true }).fill("自建");
    await p.getByPlaceholder("章节、单元、专题…").fill("单元");
    await click("添加题目");
    const badges = p.locator(".kind-choice .kind-label");
    await badges.first().waitFor();
    for (const [colorScheme, expected] of [
      ["dark", ["193e5e", "543519", "3f3259", "17483f", "552d43"]],
      ["light", ["dbeafe", "ffedd5", "ede9fe", "ccfbf1", "fce7f3"]],
    ]) {
      await p.emulateMedia({ colorScheme });
      await p.waitForFunction(
        (dark) => document.documentElement.classList.contains("dark") === dark,
        colorScheme === "dark",
      );
      const colors = await badges.evaluateAll((nodes) =>
        nodes.map((el) => {
          if (
            el.scrollWidth > el.clientWidth ||
            el.getBoundingClientRect().right > innerWidth
          )
            throw Error("题型标签超出可用宽度");
          return getComputedStyle(el).backgroundColor;
        }),
      );
      assert.deepEqual(
        colors,
        expected.map(
          (hex) =>
            "rgb(" +
            hex
              .match(/../g)
              .map((c) => parseInt(c, 16))
              .join(", ") +
            ")",
        ),
      );
    }
    await p.getByLabel("题目", { exact: true }).fill("这是题目");
    await p.getByLabel("选项A", { exact: true }).fill("一");
    await p.getByLabel("选项B", { exact: true }).fill("二");
    await click("A");
    await click("保存题目");
    await click("保存题库");
    await p.locator(".bank-editor").waitFor({ state: "hidden" });
    await click("题库");
    await click("管理题目");
    await p.getByText("这是题目", { exact: true }).waitFor();
    if (process.env.SHOT)
      await p.screenshot({ path: "test-results/editor" + width + ".png" });
    await click("编辑");
    await p
      .locator(".img-field input[type=file]")
      .first()
      .setInputFiles({ name: "t.png", mimeType: "image/png", buffer: png });
    await p.locator(".picture img").first().waitFor();
    await click("保存题目");
    await click("保存题库");
    await p.locator(".bank-editor").waitFor({ state: "hidden" });
    await p.locator('input[accept=".xlsx,.praxis"]').setInputFiles({
      name: "图文.xlsx",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(data),
    });
    await click("导入前编辑");
    await click("专题管理");
    await p.getByText("第二组", { exact: true }).waitFor();
    await click("应用修改");
    await click("确认导入");
    await click("顺序练习");
    await p.locator(".front .picture img").first().click();
    await p.locator(".viewer img").waitFor();
    await p.goBack();
    await p.locator(".viewer").waitFor({ state: "hidden" });
    await p.locator(".front").click();
    await p.locator("article .picture img").waitFor();
    await p.locator(".rail .known").click();
    await p.locator(".option .picture img").waitFor();
    await click("我的");
    await click("存储空间管理");
    await click("清理临时缓存");
    await p.getByText(/已释放图片/).waitFor();
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log(width, "editor, preview, pictures, zoom and cleanup ok");
    await p.close();
  }
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(-550));
  throw e;
} finally {
  await browser.close();
  await server.close();
}
