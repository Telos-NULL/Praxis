import { remember } from "./memory.js";
import { openDB } from "idb";
export const uid = () => crypto.randomUUID();
const candidate =
  typeof document === "undefined"
    ? self.name
    : localStorage.getItem("praxis-active");
export const spaceName = /^praxis-v3-[a-f0-9-]{36}$/.test(candidate)
  ? candidate
  : "praxis-v3";
export const database = openDB(spaceName, 2, {
  upgrade(db, old, version, tx) {
    if (!old)
      for (const n of ["events", "queue", "parts", "settings", "blocks"])
        db.createObjectStore(n);
    tx.objectStore("events").createIndex("ordered", ["time", "id"]);
    tx.objectStore("events").createIndex("history", [
      "b",
      "q",
      "epoch",
      "time",
      "id",
    ]);
  },
});
export async function insert(events, pending = true) {
  const db = await database,
    tx = db.transaction(["events", "queue", "settings"], "readwrite");
  const settings = tx.objectStore("settings"),
    last = await settings.get("checkpointKey");
  if (last && events.some((e) => indexedDB.cmp([e.time, e.id], last) <= 0)) {
    settings.delete("checkpointKey");
    settings.delete("checkpoint");
  }
  settings.put(uid(), "generation");
  for (const e of events) {
    tx.objectStore("events").put(e, e.id);
    if (pending) tx.objectStore("queue").put(e, e.id);
  }
  await tx.done;
}
export async function hash(s) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
}
export async function saveParts(qs) {
  const db = await database,
    parts = [];
  for (let start = 0; start < qs.length;) {
    let rows = [],
      size = 0;
    while (start < qs.length && rows.length < 300 && size < 120000) {
      const q = qs[start++];
      size += JSON.stringify(q).length;
      rows.push(q);
    }
    const h = await hash(JSON.stringify(rows));
    parts.push(h);
    if (!(await db.getKey("parts", h))) await db.put("parts", rows, h);
  }
  return parts;
}
export async function loadParts(parts) {
  const db = await database;
  return (await Promise.all(parts.map((h) => db.get("parts", h)))).flat();
}
export function event(b, type, data = {}) {
  return { ...data, id: uid(), b, type, time: Date.now() };
}
export const compare = (a, b) => a.time - b.time || a.id.localeCompare(b.id);
export function project(events, map = new Map()) {
  for (const e of events.slice().sort(compare)) {
    let s = map.get(e.b);
    if (!s) {
      s = {
        b: e.b,
        attempts: 0,
        objective: 0,
        activity: {},
        right: 0,
        days: {},
        tasks: new Map(),
        versions: [],
        states: new Map(),
        history: [],
        scores: [],
        round: "",
        epoch: "",
        plan: { daily: 30, review: 15 },
      };
      map.set(e.b, s);
    }
    switch (e.type) {
      case "bank":
        s.versions.push(e);
        s.bank = e;
        break;
      case "remove":
        s.deleted = e.value;
        break;
      case "archive":
        s.archived = e.value;
        break;
      case "plan":
        s.plan = e.plan;
        break;
      case "task":
        if (e.epoch === s.epoch)
          s.tasks.set(e.id, { ...e, i: 0, count: 0, hits: 0 });
        break;
      case "close":
        s.tasks.delete(e.session);
        break;
      case "reset":
        s.attempts = s.objective = s.right = 0;
        s.activity = {};
        s.days = {};
        s.tasks.clear();
        s.epoch = e.id;
        s.round = "";
        s.states.clear();
        s.history = [];
        s.scores = [];
        break;
      case "round":
        if ((e.epoch || "") === s.epoch) s.round = e.id;
        break;
      case "score":
        s.tasks.delete(e.session);
        if ((e.epoch || "") === s.epoch) s.scores.push(e);
        break;
      default:
        apply(s, e);
    }
  }
  return [...map.values()].filter((s) => s.bank);
}
export function apply(s, e) {
  if ((e.epoch || "") !== s.epoch) return;
  const v = s.states.get(e.q) || { count: 0, right: 0, streak: 0 };
  if (e.type === "star") v.star = e.value;
  if (e.type === "dismiss") v.wrong = false;
  if (e.type === "answer") {
    const task = s.tasks.get(e.session);
    if (task && task.i <= e.position) {
      if (e.insertAt != null) {
        (task.inserts ??= []).push([e.insertAt, e.q]);
        task.total++;
      }
      task.subjective = e.selfCount || 0;
      task.i = e.position + 1;
      task.count = e.count;
      task.hits = e.hits;
    }
    s.attempts++;
    remember(s, v, e);
    const day = new Date(e.time).toDateString();
    s.days[day] = (s.days[day] || 0) + 1;
    s.history.push(e);
    if (s.history.length > 50) s.history.shift();
    v.count++;
    v.last = e.time;
    if (e.round === s.round || v.round !== s.round) v.round = e.round;
  }
  s.states.set(e.q, v);
}

export async function readProjection(db) {
  const tx = db.transaction(["settings", "events"]),
    cfg = tx.objectStore("settings"),
    idx = tx.objectStore("events").index("ordered");
  const gen = await cfg.get("generation");
  let key = await cfg.get("checkpointKey"),
    map = key ? await cfg.get("checkpoint") : new Map(),
    n = 0;
  while (true) {
    const events = await idx.getAll(
      key ? IDBKeyRange.lowerBound(key, true) : null,
      4096,
    );
    if (!events.length) break;
    project(events, map);
    n += events.length;
    const last = events.at(-1);
    key = [last.time, last.id];
    if (events.length < 4096) break;
  }
  await tx.done;
  if (n >= 1000) {
    const save = db.transaction("settings", "readwrite");
    if ((await save.store.get("generation")) === gen) {
      save.store.put(key, "checkpointKey");
      save.store.put(map, "checkpoint");
    }
    await save.done;
  }
  return [...map.values()].filter((s) => s.bank);
}
