export const ratings = { known: "会", forgotten: "不会", fuzzy: "模糊" };
export const intervals = [0, 1, 2, 4, 7, 15, 30, 60, 90];
export const practiceModes = ["今日任务", "到期复习", "智能记忆"];
export function dayKey(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
}
export function forecast(v, rating, day) {
  const first = v.day !== day;
  let level = v.level || 0;
  if (first)
    level =
      rating === "known"
        ? Math.min(8, level + 1)
        : rating === "fuzzy"
          ? Math.max(1, level - 1)
          : 0;
  const repeats = first ? 0 : v.repeats + 1;
  let need = first ? 0 : v.need;
  if (rating === "forgotten") need = 2;
  else if (rating === "fuzzy") need = Math.max(1, need);
  else need = Math.max(0, need - 1);
  const gap =
    rating === "forgotten"
      ? v.rating === "forgotten"
        ? 2
        : 3
      : rating === "fuzzy"
        ? v.rating === "fuzzy"
          ? 5
          : 8
        : 5;
  return {
    day,
    level,
    repeats,
    need,
    gap,
    dueDay: first ? day + Math.max(1, intervals[level]) : v.dueDay,
  };
}
export function remember(s, v, e) {
  const rating = e.rating || (e.ok ? "known" : "forgotten"),
    day = e.day ?? dayKey(e.time);
  const stats = (s.activity[day] ??= { fresh: 0, review: 0, repeat: 0 });
  if (v.day === day) stats.repeat++;
  else if (v.count) stats.review++;
  else stats.fresh++;
  delete v.fuzzyDismissed;
  delete v.choice;
  if (e.choice) {
    // Keep the prior scheduling inputs so changing confidence never counts as another attempt.
    const { day, level, repeats, need, rating, dueDay } = v;
    v.choice = {
      id: e.id,
      ok: e.ok,
      before: { day, level, repeats, need, rating, dueDay },
    };
  }
  Object.assign(v, forecast(v, rating, day), { rating });
  v[rating] = (v[rating] || 0) + 1;
  v.wrong = e.subjective ? rating === "forgotten" : !e.ok;
  v.due = v.dueDay * 86400000;
  if (!e.subjective) {
    s.objective++;
    v.objective = (v.objective || 0) + 1;
    s.right += Number(e.ok);
    v.right += Number(e.ok);
  }
}
export function changeConfidence(v, e) {
  if (!v.choice || v.choice.id !== e.target) return false;
  const rating = e.value ? "fuzzy" : v.choice.ok ? "known" : "forgotten";
  delete v.fuzzyDismissed;
  v[v.rating]--;
  v[rating] = (v[rating] || 0) + 1;
  Object.assign(v, forecast(v.choice.before, rating, v.day), { rating });
  v.due = v.dueDay * 86400000;
  return true;
}
export function isDue(v, day) {
  return v.dueDay <= day || (v.day === day && v.need > 0 && v.repeats < 5);
}
export function rebuildList(base, task) {
  const list = base.slice();
  for (const [index, id] of task?.inserts || []) list.splice(index, 0, id);
  return list;
}
export function summary(s, questions, day) {
  const counts = { known: 0, forgotten: 0, fuzzy: 0 },
    levels = [0, 0, 0, 0, 0, 0],
    future = Array(7).fill(0);
  let rated = 0,
    mastered = 0,
    stubborn = 0,
    streak = 0;
  for (const q of questions) {
    const v = s.states.get(q.id);
    if (!v?.count) {
      levels[0]++;
      continue;
    }
    if (!v.fuzzyDismissed) counts[v.rating]++;
    if (q.k === 4) {
      rated++;
      if (v.rating === "known") mastered++;
    }
    levels[
      v.rating === "forgotten"
        ? 1
        : v.rating === "fuzzy"
          ? 2
          : v.level >= 5
            ? 5
            : v.level >= 3
              ? 4
              : 3
    ]++;
    const delta = Math.max(0, v.dueDay - day);
    if (delta < 7) future[delta]++;
    if (v.need && v.repeats >= 5) stubborn++;
  }
  for (let d = s.activity[day] ? day : day - 1; s.activity[d]; d--) streak++;
  return {
    counts,
    levels,
    future,
    streak,
    stubborn,
    mastery: rated ? Math.round((mastered / rated) * 100) + "%" : "—",
    today: s.activity[day] || { fresh: 0, review: 0, repeat: 0 },
  };
}
