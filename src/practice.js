export function coverage(done, total) {
  return !total
    ? 0
    : done === total
      ? 100
      : Math.min(99.9, Math.floor((done * 1000) / total) / 10);
}
export function marking(answer, pick) {
  const missed = [...answer].filter((c) => !pick.includes(c)).join("、");
  const extra = [...pick].filter((c) => !answer.includes(c)).join("、");
  return {
    missed,
    extra,
    category: missed ? (extra ? "混合" : "漏选") : extra ? "错选" : "正确",
  };
}
export function duplicates(rows) {
  const seen = new Map(),
    aliases = [],
    groups = new Map(),
    suspects = [],
    variants = new Map();
  for (const q of rows) {
    const key = JSON.stringify([
      q.c,
      q.k,
      q.t.trim(),
      q.o,
      q.a,
      q.x || "",
      q.ax || "",
    ]);
    const first = seen.get(key);
    if (first) {
      aliases.push([q.id, first.id]);
      if (!groups.has(first.id)) groups.set(first.id, [first.n]);
      groups.get(first.id).push(q.n);
    } else {
      seen.set(key, q);
      const loose = JSON.stringify([
        q.c,
        q.k,
        q.t.replace(/\s+/g, " "),
        [...q.o].sort(),
      ]);
      const other = variants.get(loose);
      if (other) suspects.push([other.n, q.n]);
      else variants.set(loose, q);
    }
  }
  return { aliases, groups: [...groups.values()], suspects };
}
export function uniqueList(ids, aliases) {
  return [...new Set(ids.map((id) => aliases?.get(id) || id))];
}
export function rebuildQueue(base, task, aliases, valid) {
  const ids = uniqueList(
    base.filter((id) => valid.has(aliases?.get(id) || id)),
    aliases,
  );
  for (const [at, id] of task?.inserts || []) {
    const mapped = aliases?.get(id) || id;
    if (valid.has(mapped)) ids.splice(at, 0, mapped);
  }
  return ids;
}
export function remainingPosition(ids, task) {
  const seen = new Map();
  return ids.findIndex((id) => {
    const ordinal = (seen.get(id) || 0) + 1;
    seen.set(id, ordinal);
    return (
      (task.completed?.get(id) || 0) < ordinal &&
      !task.deferred?.has(id) &&
      !task.papers?.has(id)
    );
  });
}
export function dailyPool(rows, state, round, limit) {
  return rows
    .filter((x) => state(x).round !== round)
    .slice(0, Math.max(0, limit));
}
