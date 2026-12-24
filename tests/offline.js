import { chromium } from "@playwright/test";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 23528 } });
const b = await chromium.launch({ channel: "msedge" });
try {
  const p = await b.newPage();
  p.setDefaultTimeout(8000);
  await p.goto(server.resolvedUrls.local[0]);
  await p.waitForSelector("h1");
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.reload();
  await p.waitForSelector("h1");
  await p.context().setOffline(true);
  await p.reload();
  await p.waitForSelector("h1");
  await p.waitForSelector("a[download]");
  assert.ok(
    await p.evaluate(async () => {
      const f = await fetch(document.querySelector("a[download]").href);
      return f.ok && (await f.blob()).size > 3000;
    }),
  );
  console.log("offline page + template", p.url());
  await p.evaluate(async () => {
    const d = await new Promise((resolve) => {
      const r = indexedDB.open("praxis-v3");
      r.onsuccess = () => resolve(r.result);
    });
    const t = d.transaction(["events", "parts"], "readwrite"),
      events = t.objectStore("events");
    t.objectStore("parts").put(
      [{ id: "q", k: 0, t: "test", o: ["one", "two"], a: "B" }],
      "p",
    );
    events.put(
      {
        id: "b",
        type: "bank",
        time: 1,
        meta: ["测试"],
        parts: ["p"],
        count: 1,
        b: "b",
      },
      "b",
    );
    for (let i = 0; i < 10000; i++)
      events.put(
        {
          type: "answer",
          q: "q",
          time: i + 2,
          b: "b",
          id: String(i),
          ok: true,
          round: "",
        },
        String(i),
      );
    await new Promise((resolve) => (t.oncomplete = resolve));
    d.close();
  });
  for (let i = 0; i < 2; i++) {
    await p.reload();
    await p.getByText("测试", { exact: true }).last().waitFor();
    await p.getByText("统计", { exact: true }).click();
    await p.getByText(/累计 10000 次作答/).waitFor();
  }
  console.log("offline 10k answers + snapshot reload ok");
} finally {
  await b.close();
  await server.close();
}
