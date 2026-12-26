import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
const server = await createServer({
  server: { host: "127.0.0.1", port: 23576 },
});
await server.listen();
const browser = await chromium.launch({ channel: "msedge" });
try {
  for (const [count, conflict] of [
    [100, false],
    [500, false],
    [8, true],
  ]) {
    const page = await browser.newPage();
    await page.route("**/blank", (r) =>
      r.fulfill({ contentType: "text/html", body: "<body></body>" }),
    );
    await page.goto(server.resolvedUrls.local[0] + "blank");
    const result = await page.evaluate(
      async ({ count, conflict }) => {
        const { stage, uploadImages } = await import("/src/media.js");
        const { client } = await import("/src/sync/platform.js");
        const { digest } = await import("/src/assets.js");
        const { pipeline, pool, transport } =
          await import("/src/sync/transport.js");
        const check = (ok) => {
          if (!ok) throw Error("invalid sync operation");
        };
        const sha = (n) => String(n).padStart(40, "0");
        let head = sha(1),
          base = sha(2),
          seq = 2,
          tree,
          commit,
          calls = 0,
          patches = 0;
        const stored = new Map(),
          images = new Map();
        window.fetch = async (url, options) => {
          calls++;
          const path = new URL(url).pathname.slice("/repos/test/data".length);
          const data = options.body && JSON.parse(options.body);
          if (!path) return Response.json({ id: 1, private: true });
          if (path === "/branches/main")
            return Response.json({
              commit: { sha: head, commit: { tree: { sha: base } } },
            });
          if (path === "/git/trees") {
            check(data.base_tree === base && data.tree.length <= 8);
            tree = { sha: sha(++seq), entries: data.tree };
            return Response.json({ sha: tree.sha });
          }
          if (path === "/git/commits") {
            check(data.tree === tree.sha && data.parents[0] === head);
            commit = sha(++seq);
            return Response.json({ sha: commit });
          }
          if (path === "/git/refs/heads/main") {
            check(
              options.method === "PATCH" &&
                data.force === false &&
                data.sha === commit,
            );
            patches++;
            if (conflict) return Response.json({}, { status: 422 });
            head = commit;
            base = tree.sha;
            for (const e of tree.entries) stored.set(e.path, e.content);
            return Response.json({ object: { sha: head } });
          }
          if (path.startsWith("/contents/") && options.method === "PUT") {
            stored.set(path.slice(10), atob(data.content));
            return Response.json({ content: { sha: sha(++seq) } });
          }
          throw Error(path);
        };
        const stats = { hits: 0, requests: 0, sent: 0, received: 0 };
        const api = client(
          "github",
          "https://github.com/test/data",
          "github_pat_test",
          "main",
          { stats },
        );
        await api.check();
        for (let i = 0; i < count; i++) {
          const bytes = new TextEncoder().encode("image-" + i);
          const h = await digest(bytes);
          images.set(h, "image-" + i);
          await stage(h, new Blob([bytes]));
        }
        const events = [
          { media: [...images.keys()] },
          { media: [...images.keys()] },
        ];
        const upload = () =>
          uploadImages(api, "github/1/main", events, undefined, stats);
        await upload();
        const before = calls;
        await upload();
        check(before === calls && stats.hits === count);
        for (const [h, raw] of images) {
          const file = "praxis-v3/media/" + h.slice(0, 2) + "/" + h + "-0.txt";
          check(stored.get(file) === "1." + btoa(raw));
        }
        const policy = transport(false, { transport: "fast" });
        for (let i = 0; i < 30; i++)
          await policy.read("test", async () => true);
        check(policy.parallel() === 10);
        if (conflict) {
          let tries = 0;
          await policy.read("limited", async () => {
            if (tries++ === 0)
              throw Object.assign(new Error("rate limit"), { status: 429 });
            return true;
          });
          check(policy.parallel() === 1);
          for (let i = 0; i < 12; i++)
            await policy.read("ok", async () => true);
          check(policy.parallel() > 1);
        }
        const stop = new AbortController();
        let written = 0;
        await pipeline(
          [1, 2, 3],
          1,
          (x) => x,
          () => {
            written++;
            stop.abort();
          },
          stop.signal,
        ).catch((e) => check(e.name === "AbortError"));
        check(written === 1);
        let active = 0;
        await pool(
          [1, 2, 3],
          () => 2,
          async (i) => {
            if (i === 1) throw Error("stop");
            active++;
            await new Promise((r) => setTimeout(r, 15));
            active--;
          },
        ).catch((e) => check(e.message === "stop"));
        check(!active);
        return {
          files: stored.size,
          writes: calls - 2,
          patches,
          batched: stats.batched || 0,
        };
      },
      { count, conflict },
    );
    assert.equal(result.files, count);
    assert.equal(result.patches, conflict ? 1 : Math.floor(count / 8));
    assert.equal(
      result.writes,
      conflict ? 11 : 3 * Math.floor(count / 8) + (count % 8),
    );
    console.log({ count, conflict, ...result });
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
