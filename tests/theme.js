import { preview } from "vite";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const server = await preview({ preview: { port: 24769, host: "127.0.0.1" } }),
  browser = await chromium.launch({ channel: "msedge" });
try {
  for (const [w, h, scale] of [
    [2560, 1440, 1.5],
    [1920, 1080, 1.25],
    [2560, 1600, 1.75],
    [1280, 800, 1],
    [780, 1600, 2],
    [1290, 2400, 3],
    [1920, 1080, 1.125],
    [1920, 1080, 1.375],
    [2560, 1440, 1.875],
  ]) {
    const p = await browser.newPage({
      viewport: { width: Math.round(w / scale), height: Math.round(h / scale) },
      deviceScaleFactor: scale,
      colorScheme: "light",
    });
    p.setDefaultTimeout(8000);
    await p.goto(server.resolvedUrls.local[0]);
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    await p
      .locator("input[type=file]")
      .setInputFiles("public/banks/Praxis_毛概（2023版）960题.xlsx");
    await click("确认导入");
    await p.getByText("开始今日任务", { exact: true }).waitFor();
    await click("我的");
    await p.locator(".theme-tabs").waitFor();
    await p.waitForTimeout(300);
    // Uniform test surface exposes a single leaking pixel without matching text or card borders.
    await p.addStyleTag({
      content: `body::after{content:'';position:fixed;inset:0;background:white;z-index:9999;pointer-events:none}.dark body::after{background:black}
:root[data-theme-fx]::view-transition-new(root),:root[data-theme-fx]::view-transition-old(root){animation-play-state:paused!important}`,
    });
    for (const i of [1, 0]) {
      await p.locator(".theme-tabs button").nth(i).click();
      await p.waitForFunction(() =>
        document
          .getAnimations()
          .some((a) => a.animationName === "reveal-theme"),
      );
      for (const j of [35, 60, 90]) {
        await p.evaluate(
          ({ i, j }) => {
            const a = document
              .getAnimations()
              .find((a) => a.animationName === "reveal-theme");
            a.currentTime =
              (a.effect.getTiming().duration * (i ? j : 100 - j)) / 100;
          },
          { i, j },
        );
        await p.waitForTimeout(65);
        const png = (await p.screenshot()).toString("base64");
        const peak = await p.evaluate(
          async ({ png, j }) => {
            const im = new Image();
            im.src = "data:image/png;base64," + png;
            await im.decode();
            const c = document.createElement("canvas");
            c.width = im.width;
            c.height = im.height;
            const ctx = c.getContext("2d");
            ctx.drawImage(im, 0, 0);
            const data = ctx.getImageData(0, 0, c.width, c.height).data;
            const v = (k) =>
              Math.round(
                parseFloat(
                  document.documentElement.style.getPropertyValue(
                    "--theme-" + k,
                  ),
                ) * devicePixelRatio,
              );
            let peak = 0;
            for (let y = 3; y < c.height - 3; y++)
              for (let x = 3; x < c.width - 3; x++) {
                const n = (y * c.width + x) * 4,
                  step = c.width * 4;
                peak = Math.max(
                  peak,
                  Math.abs(data[n] - (data[n - 8] + data[n + 8]) / 2),
                  Math.abs(
                    data[n] - (data[n - step * 2] + data[n + step * 2]) / 2,
                  ),
                );
              }
            if (
              data[(v("top") * c.width + v("left")) * 4] > 10 ||
              (j === 35 && data[0] < 245)
            )
              throw Error("Missing mask");
            return peak;
          },
          { png, j },
        );
        console.log(w, scale, i, j, peak);
        assert.ok(peak < 20, "Visible seam at " + scale + "x");
      }
      await p.evaluate(() =>
        document
          .getAnimations()
          .find((a) => a.animationName === "reveal-theme")
          .finish(),
      );
      await p.waitForFunction(() => !document.documentElement.dataset.themeFx);
    }
    await p.close();
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
