import { openDB } from "idb";
import { database, spaceName, loadParts } from "./data.js";
import { ids, digest, imageBlob } from "./assets.js";
import { detect, client } from "./sync/platform.js";
const cache = openDB("praxis-images-v1", 1, {
  upgrade(db) {
    for (const n of ["meta", "data", "prefs"]) db.createObjectStore(n);
  },
});
const key = (h) => spaceName + "/" + h,
  unit = 1048576;
const path = (h, i) =>
  "praxis-v3/media/" + h.slice(0, 2) + "/" + h + "-" + i + ".txt";
let getAuth = () => null;
export function credentials(fn) {
  getAuth = fn;
}
export async function stage(h, blob, task) {
  if ((await digest(await blob.arrayBuffer())) !== h)
    throw Error("图片校验失败");
  const d = await cache,
    tx = d.transaction(["data", "meta"], "readwrite"),
    m = tx.objectStore("meta"),
    id = key(h);
  const old = await m.get(id);
  m.put(
    {
      ...old,
      id,
      time: Date.now(),
      size: blob.size,
      task: old && old.task !== task ? null : task,
    },
    id,
  );
  tx.objectStore("data").put(blob, id);
  await tx.done;
}
// Derive protection from live drafts, including legacy drafts and shared images.
async function draftImages() {
  const db = await database,
    hashes = new Set();
  let cursor = await db
    .transaction("settings")
    .store.openCursor(IDBKeyRange.bound("editor/", "editor/\uffff"));
  while (cursor) {
    const { data, edit } = cursor.value;
    for (const h of ids([
      ...data.qs,
      ...(data.trash || []),
      ...(edit ? [edit] : []),
    ]))
      hashes.add(key(h));
    for (const issue of data.issues || [])
      if (issue[2]) hashes.add(key(issue[2]));
    cursor = await cursor.continue();
  }
  return hashes;
}
export async function dropImport(task) {
  if (!task) return;
  const drafts = await draftImages();
  const d = await cache;
  for (const item of await d.getAll("meta")) {
    if (item.task !== task || !item.id.startsWith(spaceName + "/")) continue;
    const tx = d.transaction(["data", "meta"], "readwrite"),
      m = await tx.objectStore("meta").get(item.id);
    if (
      m?.task === task &&
      !m.remote &&
      !m.permanent &&
      !drafts.has(item.id) &&
      !m.pins?.length
    ) {
      tx.objectStore("meta").delete(item.id);
      tx.objectStore("data").delete(item.id);
    }
    await tx.done;
  }
}
export async function mark(h, fields) {
  const d = await cache,
    tx = d.transaction("meta", "readwrite"),
    id = key(h),
    m = await tx.store.get(id);
  if (m) tx.store.put({ ...m, ...fields, time: Date.now() }, id);
  await tx.done;
}
export async function saveImage(file, compress = true) {
  if (file.size > 24 * unit) throw Error("单图超过 24 MB，请压缩后再试");
  const raw = await imageBlob(new Uint8Array(await file.arrayBuffer()));
  const bitmap = await createImageBitmap(raw);
  let blob = raw;
  try {
    if (bitmap.width * bitmap.height > 60000000) throw Error("图片尺寸过大");
    if (compress && raw.size > 750000) {
      const scale = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height));
      const cv = new OffscreenCanvas(
        Math.max(1, Math.round(bitmap.width * scale)),
        Math.max(1, Math.round(bitmap.height * scale)),
      );
      cv.getContext("2d").drawImage(bitmap, 0, 0, cv.width, cv.height);
      const small = await cv.convertToBlob({
        type: "image/webp",
        quality: 0.94,
      });
      if (small.size < blob.size) blob = small;
    }
  } finally {
    bitmap.close();
  }
  const h = await digest(await blob.arrayBuffer());
  await stage(h, blob);
  return h;
}
export async function localImage(h) {
  const d = await cache,
    blob = await d.get("data", key(h));
  if (blob) await mark(h, {});
  return blob;
}
async function send(api, h, blob, signal) {
  const step = 360000,
    count = Math.ceil(blob.size / step);
  for (let i = 0; i < count; i++) {
    signal?.throwIfAborted();
    const raw = new Uint8Array(
      await blob.slice(i * step, (i + 1) * step).arrayBuffer(),
    );
    let s = "";
    for (let j = 0; j < raw.length; j += 8192)
      s += String.fromCharCode(...raw.subarray(j, j + 8192));
    const text = count + "." + btoa(s),
      file = path(h, i);
    try {
      await api.write(file, text, undefined, "保存 Praxis 题库图片");
    } catch (e) {
      if (
        ![400, 409, 422].includes(e.status) ||
        (await api.read(file))?.text !== text
      )
        throw e;
    }
  }
}
export const partsOf = (e) => [
  ...(e.parts || []),
  ...(e.trashParts || []),
  ...(e.mediaParts || []),
];
export async function imageIds(events) {
  const set = new Set();
  for (const e of events)
    for (const h of e.mediaParts?.length
      ? await loadParts(e.mediaParts)
      : e.media || [])
      set.add(h);
  return [...set];
}
export async function uploadImages(api, space, events, signal) {
  const d = await cache;
  const db = await database,
    list = await imageIds(events);
  const tx = db.transaction("settings");
  const keys = await Promise.all(
    list.map((h) => tx.store.getKey(space + ":image/" + h)),
  );
  for (const [index, h] of list.entries()) {
    if (keys[index]) continue;
    signal?.throwIfAborted();
    if (!/^[a-f0-9]{64}$/.test(h)) throw Error("图片编号无效");
    const m = await d.get("meta", key(h));
    if (m?.remote === space) continue;
    const blob = await localImage(h);
    if (!blob) {
      await fetchImage(api, h, signal);
    } else await send(api, h, blob, signal);
    await db.put("settings", true, space + ":image/" + h);
    await mark(h, { remote: space });
  }
}
async function fetchImage(api, h, signal) {
  const all = [];
  let count = 1;
  for (let i = 0; i < count; i++) {
    signal?.throwIfAborted();
    const file = await api.read(path(h, i));
    if (!file) throw Error("远端图片不存在");
    const [n, body] = file.text.split(".");
    if (
      !/^[1-9]\d?$/.test(n) ||
      Number(n) > 70 ||
      (i && count !== Number(n)) ||
      !body ||
      body.length > 480000
    )
      throw Error("图片分片无效");
    count = Number(n);
    all.push(Uint8Array.from(atob(body), (c) => c.charCodeAt(0)));
  }
  const raw = new Uint8Array(await new Blob(all).arrayBuffer());
  if ((await digest(raw)) !== h) throw Error("远端图片校验失败");
  return imageBlob(raw);
}
let checked,
  expires = 0;
async function remote(signal) {
  const cfg = getAuth();
  if (!cfg?.token || !cfg.bound) throw Error("请联网并授权个人仓库以下载图片");
  const { repo, branch, identity } = cfg.bound;
  const provider = detect(repo);
  const api = client(provider, repo, cfg.token, branch, { signal });
  if (checked !== identity || Date.now() > expires) {
    const info = await api.check();
    if (
      provider + "/" + info.repositoryId + "/" + info.branch !== identity ||
      (info.visibility !== "私有" && !cfg.bound.public)
    )
      throw Error("仓库身份或可见性已变更");
    checked = identity;
    expires = Date.now() + 30000;
  }
  if ((await (await database).get("settings", "space")) !== identity)
    throw Error("仓库绑定已变更");
  return { api, identity };
}
const inflight = new Map();
export async function getImage(h, signal) {
  if (!/^[a-f0-9]{64}$/.test(h)) throw Error("无效图片引用");
  signal?.throwIfAborted();
  const blob = await localImage(h);
  if (blob) return blob;
  if (!signal && inflight.has(h)) return inflight.get(h);
  const run = (async () => {
    const { api, identity } = await remote(signal);
    const b = await fetchImage(api, h, signal);
    await stage(h, b);
    await mark(h, { remote: identity, permanent: true });
    scheduleTrim();
    return b;
  })();
  if (!signal) inflight.set(h, run);
  try {
    return await run;
  } finally {
    if (!signal) inflight.delete(h);
  }
}
export async function collect(list, signal, progress, protect = false) {
  for (const [i, h] of list.entries()) {
    signal?.throwIfAborted();
    await getImage(h, signal);
    if (protect) await mark(h, { permanent: true, remote: null });
    progress?.(i + 1, list.length);
  }
}
export const allIds = async () =>
  imageIds(await (await database).getAll("events"));
export async function stats() {
  const d = await cache,
    entries = await d.getAll("meta"),
    quota = (await navigator.storage?.estimate?.()) || {},
    pref = (await d.get("prefs", "limit")) || 0;
  const auto = matchMedia("(max-width:820px)").matches ? 200 : 450;
  const available = Math.max(0, (quota.quota ?? 1e10) - (quota.usage || 0));
  const evictable = entries.filter((x) => x.remote && !x.pins?.length);
  const sum = (arr) => arr.reduce((n, m) => n + m.size, 0);
  const limit = Math.max(
    0,
    Math.min((pref || auto) * unit, (available + sum(evictable)) * 0.7),
  );
  return {
    entries,
    limit,
    pref,
    used: sum(evictable),
    total: sum(entries),
    pinned: sum(entries.filter((x) => x.pins?.length)),
    quota,
    evictable,
  };
}
export async function setLimit(mb) {
  await (await cache).put("prefs", mb, "limit");
  await trim();
}
export const activeImages = new Map();
export const protectedMedia = new Set();
export async function trim(manual = false, only = null) {
  const d = await cache,
    s = await stats(),
    drafts = await draftImages();
  let used = s.used,
    freed = 0;
  for (const m of s.entries.sort((a, b) => a.time - b.time)) {
    if (only && !only.has(m.id)) continue;
    if (
      !m.id.startsWith(spaceName + "/") ||
      drafts.has(m.id) ||
      protectedMedia.has(m.id.split("/")[1]) ||
      activeImages.has(m.id.split("/")[1]) ||
      m.pins?.length
    )
      continue;
    const orphan = !m.permanent && !m.remote && Date.now() - m.time > 86400000;
    if (
      !orphan &&
      (!m.remote || (!manual && (s.used <= s.limit || used <= s.limit * 0.75)))
    )
      continue;
    const tx = d.transaction(["meta", "data"], "readwrite"),
      current = await tx.objectStore("meta").get(m.id);
    if (
      current &&
      current.time === m.time &&
      !current.pins?.length &&
      current.remote === m.remote &&
      current.permanent === m.permanent
    ) {
      tx.objectStore("data").delete(m.id);
      tx.objectStore("meta").delete(m.id);
      freed += m.size;
      if (m.remote) used -= m.size;
    }
    await tx.done;
  }
  return freed;
}
let timer;
export function scheduleTrim() {
  clearTimeout(timer);
  timer = setTimeout(() => trim().catch(() => {}), 4000);
}
export async function pinBank(bank, on, signal, progress) {
  const d = await cache;
  if (on)
    for (const [i, h] of (bank.media || []).entries()) {
      signal.throwIfAborted();
      await getImage(h, signal);
      const tx = d.transaction("meta", "readwrite"),
        id = key(h),
        m = await tx.store.get(id);
      if (!m) throw Error("请重试图片下载");
      tx.store.put(
        { ...m, pins: [...new Set([...(m.pins || []), bank.b])] },
        id,
      );
      await tx.done;
      progress(i + 1, bank.media.length);
    }
  else {
    const cleared = new Set();
    for (const m of await d.getAll("meta"))
      if (m.id.startsWith(spaceName + "/") && m.pins?.includes(bank.b)) {
        cleared.add(m.id);
        await mark(m.id.split("/")[1], {
          pins: m.pins.filter((x) => x !== bank.b),
        });
      }
    await trim(true, cleared);
  }
}
