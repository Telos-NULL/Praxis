import { remember, changeConfidence } from "./memory.js";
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
export async function insert(events, pending = true, position) {
  const db = await database,
    tx = db.transaction(["events", "queue", "settings"], "readwrite");
  await writeEvents(tx, events, pending, position);
  await tx.done;
}
export async function writeEvents(tx, events, pending = false, position) {
  const settings = tx.objectStore("settings"),
    last = await settings.get("checkpointKey");
  if (last && events.some((e) => indexedDB.cmp([e.time, e.id], last) <= 0)) {
    settings.delete("checkpointKey");
    settings.delete("checkpoint");
  }
  settings.put(uid(), "generation");
  if (position) {
    settings.put(position, "session/" + events[0].b);
    settings.put(position, "draft/" + position.id);
  }
  if (
    pending &&
    events.length === 1 &&
    ["score", "close"].includes(events[0]?.type)
  ) {
    settings.delete("session/" + events[0].b);
    settings.delete("list/" + events[0].session);
    settings.delete("draft/" + events[0].session);
  }
  for (const e of events) {
    tx.objectStore("events").put(e, e.id);
    if (pending) tx.objectStore("queue").put(e, e.id);
  }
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
  const tx = db.transaction("parts");
  return (await Promise.all(parts.map((h) => tx.store.get(h)))).flat();
}
export function event(b, type, data = {}) {
  return { ...data, id: uid(), b, type, time: Date.now() };
}
export const compare = (a, b) => a.time - b.time || a.id.localeCompare(b.id);
export function project(events, map = new Map(), aliases = new Map()) {
  for (const e of events.slice().sort(compare)) {
    let s = map.get(e.b);
    if (!s) {
      s = {
        b: e.b,
        aliases: aliases.get(e.b) || new Map(),
        slots: new Set(),
        conflicts: new Set(),
        finished: new Set(),
        attempts: 0,
        objective: 0,
        activity: {},
        right: 0,
        days: {},
        tasks: new Map(),
        versions: [],
        states: new Map(),
        notes: new Map(),
        history: [],
        scores: [],
        round: "",
        epoch: "",
        plan: { daily: 30, review: 15 },
      };
      map.set(e.b, s);
    }
    if (
      (e.epoch || "") === s.epoch &&
      [
        "task",
        "answer",
        "defer",
        "examPick",
        "grading",
        "focus",
        "score",
        "close",
      ].includes(e.type)
    ) {
      const id = e.type === "task" ? e.id : e.session;
      const t = s.tasks.get(id);
      if (e.type === "task" || t) {
        s.lastStudy = { id, time: e.time };
        if (t) t.touched = e.time;
      }
    }
    switch (e.type) {
      case "focus": {
        const t = s.tasks.get(e.session);
        if (t) {
          t.cursor = e.cursor;
          t.cursorTime = e.time;
          t.cursorOrdinal = e.ordinal || 0;
          if (t.mode === "背题模式") (t.viewed ??= new Set()).add(e.cursor);
        }
        break;
      }
      case "bank":
        s.versions.push(e);
        s.bank = e;
        if (e.merge !== undefined) s.merge = e.merge;
        break;
      case "merge":
        s.merge = e.value;
        if (e.version === s.bank?.id) s.bank.aliases = e.aliases;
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
        if (e.epoch === s.epoch && !s.finished.has(e.id))
          s.tasks.set(e.id, {
            ...e,
            i: 0,
            count: 0,
            hits: 0,
            viewed: e.firstViewed ? new Set([e.firstViewed]) : undefined,
          });
        break;
      case "grading": {
        const task = s.tasks.get(e.session);
        if (task) task.grading = true;
        break;
      }
      case "close":
        s.tasks.delete(e.session);
        break;
      case "reset":
        s.attempts = s.objective = s.right = 0;
        s.activity = {};
        s.days = {};
        s.tasks.clear();
        s.lastStudy = null;
        s.slots.clear();
        s.conflicts.clear();
        s.finished.clear();
        s.epoch = e.id;
        s.round = "";
        s.states.clear();
        s.history = [];
        s.scores = [];
        break;
      case "round":
        if ((e.epoch || "") === s.epoch) {
          s.round = e.id;
          s.lastStudy = null;
        }
        break;
      case "score":
        s.tasks.delete(e.session);
        if ((e.epoch || "") === s.epoch && !s.finished.has(e.session)) {
          s.finished.add(e.session);
          s.scores.push(e);
        }
        break;
      default:
        apply(s, e);
    }
  }
  return [...map.values()].filter((s) => s.bank);
}
export function apply(s, e) {
  if (e.type === "note" && e.q && typeof e.value === "string") {
    const id = s.aliases?.get(e.q) || e.q;
    const old = s.notes.get(id);
    if (!old || compare(old, e) < 0) s.notes.set(id, e);
    return;
  }
  if ((e.epoch || "") !== s.epoch) return;
  if (!e.q) return;
  const id = s.aliases?.get(e.q) || e.q;
  if (e.type === "examPick") {
    const t = s.tasks.get(e.session);
    if (t && !t.completed?.has(id)) (t.papers ??= new Map()).set(id, e.pick);
    return;
  }
  if (e.type === "defer") {
    const t = s.tasks.get(e.session);
    if (t && !t.completed?.has(id)) {
      (t.deferred ??= new Set()).add(id);
      t.i = Math.max(t.i, e.position + 1);
    }
    return;
  }
  const v = s.states.get(id) || { count: 0, right: 0, streak: 0 };
  if (e.type === "star") {
    const stars = (v.stars ??= new Set());
    if (e.value) stars.add(e.q);
    else if (s.aliases?.size && !s.aliases.has(e.q) && e.group) stars.clear();
    else stars.delete(e.q);
    v.star = stars.size > 0;
  }
  if (e.type === "dismiss") {
    if (e.fuzzy) {
      if (v.rating === "fuzzy") v.fuzzyDismissed = true;
    } else v.wrong = false;
  }
  if (e.type === "confidence" && changeConfidence(v, e)) {
    const a = s.tasks.get(e.task)?.answers?.get(id)?.[e.ordinal];
    if (a?.id === e.target) a.rating = v.rating;
    const entry = s.history.find((x) => x.id === e.target);
    if (entry) entry.rating = v.rating;
  }
  if (e.type === "answer") {
    if (e.session && e.position != null) {
      const slot = JSON.stringify([
        e.session,
        e.q,
        e.ordinal ?? "p" + e.position,
      ]);
      if ((s.slots ??= new Set()).has(slot)) {
        (s.conflicts ??= new Set()).add(e.id);
        return;
      }
      s.slots.add(slot);
    }
    const task = s.tasks.get(e.session);
    if (task) {
      task.deferred?.delete(id);
      task.papers?.delete(id);
      const answers = (task.answers ??= new Map());
      if (!answers.has(id)) answers.set(id, []);
      answers.get(id).push({
        id: e.id,
        pick: e.pick,
        rating: e.rating,
        ok: e.ok,
        multi: e.multi,
        subjective: e.subjective,
      });
      const completed = (task.completed ??= new Map());
      completed.set(id, (completed.get(id) || 0) + 1);
      if (e.insertAt != null) {
        (task.inserts ??= []).push([e.insertAt, id]);
        task.total++;
      }
      task.subjective = (task.subjective || 0) + Number(!!e.subjective);
      task.i = Math.max(task.i || 0, e.position + 1);
      task.count = (task.count || 0) + 1;
      task.hits = (task.hits || 0) + Number(!e.subjective && e.ok);
      task.lastAnswer = e;
    }
    if (e.round === s.round && v.round !== s.round && !e.subjective)
      v.firstRight = e.ok;
    if (e.round === s.round && v.round !== s.round) v.firstDay = e.day;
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
  s.states.set(id, v);
}

export async function readProjection(db) {
  const tx = db.transaction(["settings", "events"]),
    cfg = tx.objectStore("settings"),
    idx = tx.objectStore("events").index("ordered");
  const gen = await cfg.get("generation");
  let key = (await cfg.get("projection41")) && (await cfg.get("checkpointKey")),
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
  const aliases = new Map();
  let replay = false;
  for (const s of map.values()) {
    const pairs = s.merge ? s.bank?.aliases || [] : [];
    const current = new Map(pairs);
    aliases.set(s.b, current);
    if (
      current.size !== s.aliases.size ||
      pairs.some(([a, b]) => s.aliases.get(a) !== b)
    )
      replay = true;
  }
  if (replay) {
    map = new Map();
    const tx = db.transaction("events"),
      idx = tx.store.index("ordered");
    let cursor;
    while (true) {
      const batch = await idx.getAll(
        cursor ? IDBKeyRange.lowerBound(cursor, true) : null,
        4096,
      );
      project(batch, map, aliases);
      if (batch.length < 4096) break;
      const last = batch.at(-1);
      cursor = [last.time, last.id];
    }
    await tx.done;
  }
  if (n >= 1000 || replay) {
    const save = db.transaction("settings", "readwrite");
    if ((await save.store.get("generation")) === gen) {
      save.store.put(true, "projection41");
      save.store.put(key, "checkpointKey");
      save.store.put(map, "checkpoint");
    }
    await save.done;
  }
  return [...map.values()].filter((s) => s.bank);
}
