const base = new URL(import.meta.env.BASE_URL + "banks/", location.origin);
const cache = async () => {
  try {
    return await caches.open("praxis-banks-" + base.pathname);
  } catch {
    return null;
  }
};
export async function catalog() {
  const url = new URL("index.json", base),
    store = await cache();
  function read(data) {
    if (data.version !== 1 || !Array.isArray(data.banks))
      throw Error("索引版本不支持");
    return data.banks.filter(
      (b) =>
        /^[a-f0-9]{64}$/.test(b.hash) &&
        /^[^/\\]+\.(xlsx|praxis)$/i.test(b.file),
    );
  }
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw Error();
    const banks = read(await res.clone().json());
    await store?.put(url, res).catch(() => {});
    return { banks };
  } catch {
    const old = await store?.match(url);
    if (!old) throw Error("暂时无法获取公共题库，请联网后刷新");
    return { banks: read(await old.json()), cached: true };
  }
}
function address(b) {
  return new URL(encodeURIComponent(b.file) + "?v=" + b.hash, base);
}
export async function available(b) {
  return !!(await (await cache())?.match(address(b)));
}
export async function downloadBank(b, signal) {
  const url = address(b),
    store = await cache();
  const old = await store?.match(url);
  const res =
    old || (await fetch(url, { signal, cache: "no-store", redirect: "error" }));
  if (!res.ok) throw Error("下载失败，请刷新列表后重试");
  const data = await res.arrayBuffer();
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== b.hash) {
    await store?.delete(url);
    throw Error("文件校验失败，请刷新列表后重试");
  }
  if (!old && store && data.byteLength <= 24e6) {
    await store.put(url, new Response(data)).catch(() => {});
    let size = 0;
    for (const req of (await store.keys()).reverse()) {
      if (req.url.endsWith("index.json")) continue;
      const item = await store.match(req);
      if (item) size += (await item.blob()).size;
      if (size > 32e6) await store.delete(req);
    }
  }
  return new File([data], b.file);
}
