import { summary, isDue } from "../memory.js";
const A = "<!-- PRAXIS-DASHBOARD-START -->",
  B = "<!-- PRAXIS-DASHBOARD-END -->";
const rate = (n, d) => (d ? ((100 * n) / d).toFixed(1) + "%" : "—");
const date = (t) => new Date(t).toISOString().slice(0, 16).replace("T", " ");
const label = (s) =>
  Array.from(String(s).replace(/\s+/g, " "))
    .slice(0, 42)
    .join("")
    .replace(/[^\p{L}\p{N} ]/gu, (c) => "&#" + c.codePointAt(0) + ";");
export function mergeReadme(old, body, now) {
  const a = old.indexOf(A),
    b = old.indexOf(B),
    nl = old.includes("\r\n") ? "\r\n" : "\n";
  if (
    old.includes("PRAXIS-DASHBOARD-") &&
    (a < 0 || b < a || old.split("PRAXIS-DASHBOARD-").length !== 3)
  )
    throw Error("README 看板标记不完整或重复，已保留原文");
  const block = [
    A,
    "",
    "## Praxis · 个人学习档案",
    "",
    "最近更新 " + date(now) + " UTC",
    "",
    body,
    "",
    B,
  ]
    .join("\n")
    .replaceAll("\n", nl);
  if (a < 0) return old + (old ? nl + nl : "") + block + nl;
  const strip = (s) => s.replace(/最近更新 [^\n]+/, "");
  if (strip(old.slice(a, b + B.length)) === strip(block)) return old;
  return old.slice(0, a) + block + old.slice(b + B.length);
}
export function bankReport(s, qs, day) {
  const chapters = new Map(),
    name = label(s.bank.meta[0]),
    { levels, future } = summary(s, qs, day);
  let done = 0,
    stars = 0,
    due = 0,
    rated = 0,
    known = 0;
  for (const q of qs) {
    const v = s.states.get(q.id) || {},
      hit = Number(v.round === s.round);
    done += hit;
    stars += Number(!!v.star);
    due += Number(!!isDue(v, day));
    if (q.k === 4 && v.count) {
      rated++;
      known += Number(v.rating === "known");
    }
    if (chapters.size >= 20 && !chapters.has(q.c)) continue;
    const r = chapters.get(q.c) || [0, 0, 0, 0];
    r[0]++;
    r[1] += hit;
    r[2] += v.right || 0;
    r[3] += v.objective || 0;
    chapters.set(q.c, r);
  }
  return {
    name,
    levels,
    future,
    done,
    stars,
    due,
    rated,
    known,
    total: qs.length,
    chapters: [...chapters].map(([c, [n, d, r, t]]) => [
      label(c),
      d + " / " + n,
      rate(r, t),
    ]),
  };
}
export function renderBoard(banks, day, storage) {
  const sum = (fn) => banks.reduce((a, b) => a + fn(b), 0);
  const active = new Set(),
    exams = [];
  for (const { s, name } of banks) {
    for (const d of Object.keys(s.activity)) active.add(+d);
    for (const e of s.scores.filter((e) => e.mode === "模拟考试").slice(-10))
      exams.push({ name, e });
  }
  let streak = 0;
  for (let i = active.has(day) ? day : day - 1; active.has(i); i--) streak++;
  const lines = [
    "[进入 Praxis](https://telos-null.github.io/Praxis/) · [下载 Excel 模板](https://telos-null.github.io/Praxis/Praxis_题库导入模板.xlsx) · [使用指南](https://github.com/Telos-NULL/Praxis#readme)",
  ];
  function table(title, headers, rows) {
    if (title) lines.push("", "### " + title);
    lines.push("");
    if (!rows.length) {
      lines.push("暂无记录。");
      return;
    }
    for (const row of [headers, headers.map(() => "---"), ...rows])
      lines.push("| " + row.join(" | ") + " |");
  }
  table(
    "学习概览",
    [
      "题库",
      "本轮已刷 / 总题数",
      "累计作答",
      "客观题正确率",
      "简答掌握率",
      "收藏",
      "待复习",
    ],
    [
      [
        banks.length,
        sum((b) => b.done) + " / " + sum((b) => b.total),
        sum((b) => b.s.attempts),
        rate(
          sum((b) => b.s.right),
          sum((b) => b.s.objective),
        ),
        rate(
          sum((b) => b.known),
          sum((b) => b.rated),
        ),
        sum((b) => b.stars),
        sum((b) => b.due),
      ],
    ],
  );
  lines.push(
    "",
    "连续学习 " +
      streak +
      " 天，累计学习 " +
      active.size +
      " 天。仅统计未归档、未删除的题库。",
  );
  table(
    "题库进度（前 40 个）",
    ["题库", "已刷 / 总题数", "本轮进度", "客观题正确率"],
    banks.slice(0, 40).map((b) => {
      const n = Math.round((10 * b.done) / (b.total || 1));
      return [
        b.name,
        b.done + " / " + b.total,
        "█".repeat(n) + "░".repeat(10 - n) + " " + rate(b.done, b.total),
        rate(b.s.right, b.s.objective),
      ];
    }),
  );
  table(
    "记忆分布",
    ["未学习", "不会", "模糊", "初步掌握", "熟悉", "熟练"],
    [Array.from({ length: 6 }, (_, i) => sum((b) => b.levels[i]))],
  );
  const days = [0, 1, 2, 3, 4, 5, 6],
    ymd = (d) => date(d * 86400000).slice(0, 10);
  table(
    "今日及最近七天学习",
    ["日期", "新题", "复习", "巩固", "合计"],
    days.map((i) => {
      const n = ["fresh", "review", "repeat"].map((k) =>
        sum((b) => b.s.activity[day - i]?.[k] || 0),
      );
      return [ymd(day - i), ...n, n.reduce((a, b) => a + b, 0)];
    }),
  );
  table(
    "未来七天复习（今天含逾期）",
    ["日期", "跨天复习量"],
    days.map((i) => [ymd(day + i), sum((b) => b.future[i])]),
  );
  table(
    "最近模拟考试",
    ["时间（UTC）", "题库", "题量", "客观题正确率"],
    exams
      .sort((a, b) => b.e.time - a.e.time)
      .slice(0, 10)
      .map(({ name, e }) => [
        date(e.time),
        name,
        e.total,
        rate(e.hits, e.count - (e.subjective || 0)),
      ]),
  );
  lines.push("", "### 章节进度", "", "最多展示 10 个题库，每库前 20 章。");
  for (const b of banks.slice(0, 10)) {
    lines.push("", "<details>", "<summary>" + b.name + "</summary>");
    table("", ["章节", "本轮已刷 / 总题数", "客观题正确率"], b.chapters);
    lines.push("", "</details>");
  }
  lines.push(
    "",
    "### 存储与恢复",
    "",
    "Praxis V3 · 数据块 " +
      storage.count +
      " 个 · 历史索引页 " +
      storage.pages +
      " 个 · 压缩内容 " +
      (storage.bytes / 1048576).toFixed(2) +
      " MiB（不含 Base64 开销、索引和 Git 历史）。",
    "",
    "同步索引位于 [praxis-v3/manifest.json](./praxis-v3/manifest.json)，题库及记录保存在 praxis-v3/objects/。请勿手动修改或删除。",
    "",
    "更换设备时，在「我的 → 云端同步」填写本仓库地址、同一分支和有效令牌，再点「立即同步」。请使用私有仓库，定期导出备份，不要把令牌写入文件。",
    "",
    "此区域由 Praxis 自动维护。个人说明请写在标记以外。",
  );
  return lines.join("\n");
}
export async function publishBoard(api, body, root, sha, now) {
  for (let i = 0; i < 3; i++) {
    const file = await api.read("README.md"),
      text = mergeReadme(file?.text || "", body, now);
    if (new TextEncoder().encode(text).length > 720000)
      throw Error("README 过大，已跳过写入");
    if ((await api.read(root))?.sha !== sha)
      throw Error("云端索引已变化，下次同步重新生成");
    if (text === file?.text) return false;
    try {
      await api.write("README.md", text, file?.sha, "更新 Praxis 个人学习档案");
      return true;
    } catch (e) {
      if (i === 2 || ![400, 409, 422].includes(e.status)) throw e;
    }
  }
}
