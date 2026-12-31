<script setup>
import Profile from "./Profile.vue";
import CloudSettings from "./CloudSettings.vue";
import AnswerCard from "./AnswerCard.vue";
import PreferenceSettings from "./PreferenceSettings.vue";
import DataManagement from "./DataManagement.vue";
import AboutPraxis from "./AboutPraxis.vue";
import SyncGuide from "./SyncGuide.vue";
import { nextTick, ref, shallowRef, computed, onMounted, watch } from "vue";
import {
  BookMarked,
  CircleQuestionMark,
  CircleX,
  House,
  Library,
  BookOpen,
  ChartColumn,
  UserRound,
  ChevronLeft,
  ArrowRight,
  Shuffle,
  Star,
  CalendarDays,
  GraduationCap,
  Target,
  CircleAlert,
  FileSpreadsheet,
  Moon,
  Sun,
  Plus,
  ChevronRight,
  X,
  Check,
  Layers,
} from "@lucide/vue";
import { database, event, insert, apply, loadParts, uid } from "./data.js";
import BankEditor from "./BankEditor.vue";
import Storage from "./Storage.vue";
import Rich from "./Rich.vue";
import Zoom from "./Zoom.vue";
import { ids, refs } from "./assets.js";
import {
  credentials,
  collect,
  allIds,
  mark,
  scheduleTrim,
  getImage,
  protectedMedia,
  dropImport,
} from "./media.js";
import { NotebookPen } from "@lucide/vue";
import WrongBook from "./WrongBook.vue";
import QuestionNote from "./QuestionNote.vue";
import ToggleSwitch from "./ToggleSwitch.vue";
import { imagePattern } from "./assets.js";
import QuestionPreview from "./QuestionPreview.vue";
import { correct } from "./import.js";
import { kinds, ABC } from "./book.js";
import BindDialog from "./BindDialog.vue";
import {
  probe,
  initializeBinding,
  recover,
  authorize,
  clearAccess,
  lock,
  switchSpace,
} from "./sync/session.js";
import { spaceName } from "./data.js";
const bankKey =
  spaceName === "praxis-v3" ? "praxisV3Bank" : spaceName + "-bank";
import { prefs, themes, useTheme } from "./theme.js";
import { useUpdates } from "./updates.js";
import {
  dayKey,
  forecast,
  ratings,
  practiceModes,
  isDue,
  summary,
  rebuildList,
} from "./memory.js";
import { provide } from "vue";
import SelectMenu from "./SelectMenu.vue";
import BankLibrary from "./BankLibrary.vue";
import TransferDialog from "./TransferDialog.vue";
import SyncButton from "./SyncButton.vue";
import { navigation } from "./navigation.js";
import QuestionType from "./QuestionType.vue";
import {
  duplicates,
  coverage,
  marking,
  dailyPool,
  rebuildQueue,
  remainingPosition,
} from "./practice.js";
import Recall from "./Recall.vue";
import UpdatePrompt from "./UpdatePrompt.vue";
const { dark, displayedMode, hint, chooseTheme, cycleTheme } = useTheme();
const loaded = ref(false),
  writing = ref(0),
  saving = ref(false);
const nav = [
  { id: 0, label: "首页", icon: House },
  { id: 1, label: "题库", icon: Library },
  { id: 2, label: "刷题", icon: BookOpen },
  { id: 5, label: "复习", icon: BookMarked },
  { id: 3, label: "统计", icon: ChartColumn },
  { id: 4, label: "我的", icon: UserRound },
];
const page = ref(0),
  notice = ref(""),
  busy = ref(""),
  catalog = shallowRef([]),
  current = ref(localStorage[bankKey] || ""),
  questions = shallowRef([]),
  tick = ref(0),
  preview = shallowRef(),
  idx = ref(0),
  target = ref(""),
  strategy = ref("新建"),
  query = ref(""),
  offset = ref(0),
  chapter = ref(""),
  kind = ref(""),
  limit = ref(25),
  minutes = ref(30),
  session = ref(),
  pick = ref(""),
  result = ref(null),
  now = ref(Date.now()),
  plan = ref({}),
  syncing = ref(""),
  syncStatus = ref("未绑定仓库"),
  pending = ref(0),
  token = ref(""),
  pass = ref(""),
  vault = ref(),
  config = ref({ url: "", branch: "", auto: false }),
  bound = ref(),
  boardEnabled = ref(true),
  boardTime = ref(),
  stats = ref(),
  pendingRefresh = ref(false);
const db = database,
  channel = new BroadcastChannel(spaceName + "-updates");

const bank = computed(() => catalog.value.find((s) => s.b === current.value)),
  active = computed(() =>
    catalog.value.filter((s) => !s.deleted && !s.archived),
  ),
  name = (s) => s?.bank.meta[0] || "我的题库";

const state = (q) => {
  tick.value;
  return bank.value?.states.get(q.id) || {};
};
const total = computed(() => questions.value.length),
  done = computed(
    () =>
      questions.value.filter((q) => state(q).round === bank.value.round).length,
  ),
  percent = computed(() => coverage(done.value, total.value));
const scores = computed(() => {
  tick.value;
  return bank.value?.scores.slice(-30).reverse();
});
const history = computed(() => {
  tick.value;
  return bank.value?.history || [];
});
const day = computed(() => dayKey(now.value));
const memory = computed(() => {
  tick.value;
  return bank.value && summary(bank.value, questions.value, day.value);
});
const details = ref(null);
async function showHistory(x) {
  const record = {
    x,
    ...(await job("history", {
      config: {
        answer: x.k === 1 ? x.a : "",
        conflicts: [...bank.value.conflicts],
        b: current.value,
        q: x.id,
        ids: [
          x.id,
          ...[...bank.value.aliases]
            .filter(([, id]) => id === x.id)
            .map(([id]) => id),
        ],
        epoch: bank.value.epoch,
      },
    })),
  };
  logEntry = { id: uid(), data: record };
  routes.move({ ...snapshot(), log: logEntry.id });
}
const editor = shallowRef(null),
  editorRef = ref(),
  zoom = ref(),
  groupName = computed(() => bank.value?.bank.meta[9] || "章节");
credentials(() => ({ bound: bound.value, token: token.value }));
provide("zoom", (h, list = [h]) => {
  if (zoom.value) return;
  const entry = { list, initial: list.indexOf(h) };
  if (
    !routes.openMenu(() => {
      zoom.value = null;
      menuOpen.value = false;
    })
  ) {
    entry.nested = true;
  }
  zoom.value = entry;
  menuOpen.value = true;
});
function closeZoom() {
  if (zoom.value.nested) zoom.value = null;
  else window.history.back();
}
const menuOpen = ref(false);
const safeUpdate = computed(
  () =>
    loaded.value &&
    !editor.value &&
    !menuOpen.value &&
    !confirmation.value &&
    !promptUnlock.value &&
    !editing.value &&
    !busy.value &&
    !preview.value &&
    !syncing.value &&
    !writing.value &&
    !saving.value &&
    !details.value &&
    !(session.value && (page.value === 2 || session.value.mode === "模拟考试")),
);
const {
  version,
  checking,
  checkUpdate,
  waiting,
  later,
  upgrade,
  available,
  latest,
  onlineRelease,
  status,
  checked,
  show,
} = useUpdates(safeUpdate, message);
const metrics = computed(() => {
  tick.value;
  const h = bank.value;
  return {
    today: h?.days[new Date(now.value).toDateString()] || 0,
    accuracy: h?.objective
      ? Math.round((100 * h.right) / h.objective) + "%"
      : "—",
    wrong: questions.value.filter((q) => state(q).wrong).length,
    due: questions.value.filter((q) => isDue(state(q), day.value)).length,
    stars: questions.value.filter((q) => state(q).star).length,
  };
});
const daily = computed(() =>
  bank.value?.plan.date
    ? Math.ceil(
        (total.value - done.value) /
          Math.max(
            1,
            Math.ceil(
              (new Date(bank.value.plan.date + "T23:59:59") - now.value) /
                86400000,
            ),
          ),
      )
    : bank.value?.plan.daily || 30,
);
const bankOptions = computed(() =>
  active.value.map((s) => ({
    value: s.b,
    label: name(s),
    short: s.bank.meta[1],
    count: s.bank.count,
  })),
);
const strategies = computed(() =>
  ["新建", "追加", "更新", "完整替换"]
    .slice(0, active.value.length ? 4 : 1)
    .map((label, i) => ({
      label,
      value: label,
      description: [
        "创建独立题库",
        "保留已有题目，只添加新题",
        "更新匹配题目，保留未变题目的进度",
        "仅保留本次导入的题目",
      ][i],
      danger: i === 3,
    })),
);
const ranges = computed(() => {
  const chapters = new Map(
      (bank.value?.bank.meta[10] || []).map((c) => [
        c,
        { label: c, value: c, count: 0 },
      ]),
    ),
    types = kinds.map((label, value) => ({ label, value, count: 0 })),
    rows = [];
  let chapterTotal = 0,
    kindTotal = 0;
  for (const q of questions.value) {
    if (!chapters.has(q.c))
      chapters.set(q.c, { label: q.c, value: q.c, count: 0 });
    if (query.value && ![q.n, q.t, ...q.o].join(" ").includes(query.value))
      continue;
    const matchesChapter = !chapter.value || chapter.value === q.c,
      matchesKind = kind.value === "" || kind.value === q.k;
    if (matchesChapter) {
      types[q.k].count++;
      kindTotal++;
    }
    if (matchesKind) {
      chapters.get(q.c).count++;
      chapterTotal++;
    }
    if (matchesChapter && matchesKind) rows.push(q);
  }
  return {
    rows,
    chapters: [
      { label: "全部" + groupName.value, value: "", count: chapterTotal },
      ...chapters.values(),
    ],
    types: [{ label: "全部题型", value: "", count: kindTotal }, ...types],
  };
});
const filtered = computed(() => ranges.value.rows);
watch([query, chapter, kind], () => (offset.value = 0));
function message(t) {
  notice.value = t;
  setTimeout(() => {
    if (notice.value === t) notice.value = "";
  }, 5500);
}
let cancelJob;
let idleWorker, idleTimer;
function job(op, args = {}, progress = () => {}, signal, committed) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const w =
      (op === "sync" && idleWorker) ||
      new Worker(new URL("./worker.js", import.meta.url), {
        type: "module",
        name: spaceName,
      });
    if (op === "sync") {
      clearTimeout(idleTimer);
      idleWorker = null;
    }
    const cancel = () => w.postMessage({ cancel: true });
    signal?.addEventListener("abort", cancel, { once: true });
    if (op === "parse")
      cancelJob = () => {
        w.terminate();
        reject(Error("已取消导入"));
      };
    w.onmessage = ({ data }) => {
      if (data.committed) return committed(data.committed);
      if (data.step) return progress(data.step);
      signal?.removeEventListener("abort", cancel);
      if (op === "sync" && !data.error) {
        w.onmessage = w.onerror = null;
        idleWorker = w;
        idleTimer = setTimeout(() => {
          w.terminate();
          idleWorker = null;
        }, 30000);
      } else w.terminate();
      data.error
        ? reject(
            Object.assign(Error(data.error), {
              status: data.status,
              retryAfter: data.retryAfter,
            }),
          )
        : resolve(data.result);
    };
    w.onerror = (e) => {
      signal?.removeEventListener("abort", cancel);
      w.terminate();
      reject(Error(e.message || "后台任务异常"));
    };
    w.postMessage({ op, ...args });
  });
}
async function safe(label, fn) {
  if (busy.value) return;
  busy.value = label;
  try {
    await fn();
  } catch (e) {
    message(e.message);
  } finally {
    busy.value = "";
    cancelJob = null;
  }
}
let explicitBank = false;
async function reload(id = current.value, restoreRecent = false) {
  const d = await db;
  catalog.value = await job("project");
  const last = current.value,
    filters = [chapter.value, kind.value, query.value];
  if (restoreRecent && !explicitBank) {
    const latest = active.value
      .filter((s) => s.lastStudy)
      .sort((a, b) => b.lastStudy.time - a.lastStudy.time)[0];
    if (latest) id = latest.b;
  }
  await select(active.value.find((s) => s.b === id) || active.value[0]);
  if (last === current.value && !restoreRecent)
    [chapter.value, kind.value, query.value] = filters;
  pending.value = await d.count("queue");
  pendingRefresh.value = false;
}
async function chooseBank(s) {
  explicitBank = true;
  await select(s);
}
let bankSelection = 0,
  loadedParts,
  loadedRows;
async function select(s, preferred) {
  const request = ++bankSelection;
  const ready = () => request === bankSelection;
  current.value = s?.b || "";
  if (!localStorage[bankKey]) localStorage[bankKey] = current.value;
  const key = JSON.stringify(s?.bank.parts);
  const rows = s
    ? key === loadedParts
      ? loadedRows
      : await loadParts(s.bank.parts)
    : [];
  if (!ready()) return;
  loadedParts = key;
  loadedRows = rows;
  questions.value = rows.filter((q) => !s.aliases.has(q.id));
  plan.value = { ...s?.plan };
  query.value = chapter.value = kind.value = "";
  session.value = null;
  pick.value = "";
  result.value = null;
  if (s) {
    const d = await db;
    let saved = await d.get("settings", "session/" + s.b);
    if (
      saved &&
      (saved.epoch !== s.epoch ||
        saved.round !== s.round ||
        s.finished.has(saved.id))
    )
      saved = null;
    const recent = s.lastStudy;
    const candidate = preferred || s.tasks.get(recent?.id);
    if (
      !preferred &&
      recent &&
      recent.time > (saved?.savedAt || 0) &&
      !candidate &&
      saved?.savedAt
    )
      saved = null;
    if (
      candidate &&
      candidate.round === s.round &&
      (preferred ||
        !saved ||
        candidate.id === saved.id ||
        (recent.time > (saved.savedAt || 0) &&
          (saved.savedAt || !["背题模式", "单题练习"].includes(saved.mode))))
    ) {
      const draft =
        candidate.id === saved?.id
          ? saved
          : await d.get("settings", "draft/" + candidate.id);
      const {
        completed,
        deferred,
        lastAnswer,
        inserts,
        answers,
        papers,
        viewed,
        ...task
      } = candidate;
      saved = draft || { ...task, i: 0, result: null, pick: "" };
      if (
        candidate.mode === "背题模式" &&
        candidate.cursor &&
        (!draft || candidate.touched > draft.savedAt)
      )
        saved.question = candidate.cursor;
    }
    if (
      saved &&
      saved.epoch === s.epoch &&
      saved.round === s.round &&
      !s.scores.some((x) => x.session === saved.id)
    ) {
      const remote = s.tasks.get(saved.id);
      saved.ids = await d.get("settings", "list/" + saved.id);
      if (!saved.ids && remote?.parts) {
        saved.ids = await loadParts(remote.parts);
        await d.put("settings", saved.ids, "list/" + saved.id);
      }
      if (!saved.ids) return;
      if (!ready()) return;
      const previousId =
        saved.question || rebuildList(saved.ids, remote)[saved.i];
      saved.ids = rebuildQueue(saved.ids, remote, s.aliases, lookup.value);
      if (!saved.ids.length) {
        s.tasks.delete(saved.id);
        return;
      }
      saved.version = s.bank.id;
      saved.baseTotal = new Set(saved.ids).size;
      if (saved.mode === "背题模式" && previousId)
        saved.i = Math.max(
          0,
          saved.ids.indexOf(s.aliases.get(previousId) || previousId),
        );
      // A focus event may precede the first answer, or refer to a repeated question.
      const cursor =
        remote?.cursorTime > (saved.savedAt || 0) &&
        remote.cursorTime === remote.touched
          ? remote.cursor
          : null;
      if (cursor) {
        let ordinal = remote.cursorOrdinal || 0;
        const index = saved.ids.findIndex(
          (id) => id === (s.aliases.get(cursor) || cursor) && ordinal-- === 0,
        );
        if (index >= 0) {
          saved.i = index;
          saved.jumped = true;
          saved.pick = "";
          saved.result = null;
        }
      }
      if (remote?.completed || remote?.deferred || remote?.papers) {
        let i = remainingPosition(saved.ids, remote);

        if (
          !saved.grading &&
          saved.i >= 0 &&
          saved.ids[saved.i] &&
          (cursor ||
            (saved.jumped &&
              previousId === saved.ids[saved.i] &&
              (!remote.touched || remote.touched <= saved.savedAt)))
        )
          i = saved.i;
        if (i < 0 && remote.papers?.size && !remote.grading) i = 0;
        const oral = saved.ids
          .map((id, j) => (remote.deferred?.has(id) ? j : -1))
          .filter((j) => j >= 0);
        // A reload can interrupt the position transaction after Next was rendered.
        const advanced =
          sessionStorage.getItem(spaceName + "/advance") ===
          JSON.stringify([saved.id, saved.i, previousId, saved.count]);
        const keep =
          !advanced &&
          saved.result != null &&
          previousId === saved.ids[saved.i] &&
          remote.lastAnswer?.q === previousId &&
          (i < 0 || i === saved.i + 1);
        const grading =
          saved.grading ||
          remote.grading ||
          (i < 0 && oral.length > 0 && !remote.papers?.size);
        saved.count = remote.count;
        saved.hits = remote.hits;
        saved.subjective = remote.subjective;
        if (
          (grading && !oral.length) ||
          (i < 0 &&
            !grading &&
            (saved.mode === "模拟考试" || remote.lastAnswer?.subjective))
        ) {
          await insert([
            event(s.b, "score", {
              epoch: s.epoch,
              session: saved.id,
              mode: saved.mode,
              hits: saved.hits,
              count: saved.count,
              total: Math.max(saved.ids.length, saved.count),
              subjective: saved.subjective,
            }),
          ]);
          return reload(s.b);
        }
        if (grading) {
          saved.grading = true;
          saved.i = oral.shift();
          saved.result = null;
          saved.pick = "";
        } else if (!keep && i >= 0) {
          saved.i = i;
          if (previousId !== saved.ids[i] || saved.result != null)
            saved.pick = "";
          saved.result = null;
        } else if (!keep) {
          saved.i = saved.ids.lastIndexOf(remote.lastAnswer?.q);
          if (saved.i < 0) return;
          saved.result = remote.lastAnswer.ok;
          saved.pick = remote.lastAnswer.pick;
        }
        saved.oral = oral;
      } else if (!cursor && previousId !== saved.ids[saved.i]) {
        saved.i = Math.max(0, saved.ids.indexOf(previousId));
        saved.pick = "";
        saved.result = null;
      }
      if (saved.range) [chapter.value, kind.value, query.value] = saved.range;
      session.value = saved;
      revealed.value = !!saved.revealed && previousId === saved.ids[saved.i];
      pick.value = saved.pick || "";
      result.value = saved.result ?? null;
      if (
        !saved.grading &&
        (saved.jumped || remote?.papers?.size || saved.drafts) &&
        (saved.drafts?.[slot(saved.i).key] ||
          slot(saved.i).a ||
          slot(saved.i).paper != null)
      )
        restoreSlot(saved.i);
    }
  }
}
function changed() {
  channel.postMessage("changed");
  if (config.value.auto) {
    if (pending.value >= 30) sync(false);
    else scheduleUpload();
  }
}
async function record(e, position, owner = bank.value) {
  writing.value++;
  try {
    await commitEvent(e, position, owner);
  } finally {
    writing.value--;
  }
}
async function commitEvent(e, position, owner = bank.value) {
  await insert([e], true, position);
  pending.value++;
  changed();
  if (e.type === "score") {
    bank.value.scores.push(e);
    bank.value.lastStudy = { id: e.session, time: e.time };
    tick.value++;
  } else if (e.type === "close") {
    owner.tasks.delete(e.session);
    owner.lastStudy = { id: e.session, time: e.time };
    tick.value++;
  } else if (e.type === "grading") {
    const t = owner.tasks.get(e.session);
    if (t) t.grading = true;
    tick.value++;
  } else if (
    [
      "answer",
      "star",
      "note",
      "confidence",
      "dismiss",
      "defer",
      "examPick",
    ].includes(e.type)
  ) {
    apply(owner, e);
    if (e.session) {
      owner.lastStudy = { id: e.session, time: e.time };
      const t = owner.tasks.get(e.session);
      if (t) t.touched = e.time;
    }
    tick.value++;
  } else await reload();
}
function action(type, data = {}, s = bank.value) {
  return record(event(s.b, type, { epoch: s.epoch, ...data }));
}
const playing = ref(false),
  settingsOpen = ref(false),
  guideOpen = ref(false),
  revealed = ref(false);
let modal = "",
  previewFile,
  logEntry;
function snapshot() {
  return {
    page: page.value,
    task: playing.value ? session.value?.id : null,
    settings: settingsOpen.value,
    guide: guideOpen.value,
    preview: preview.value ? previewFile?.id : null,
    log: details.value ? logEntry?.id : null,
    modal,
    edit: editor.value?.key,
    bank: current.value,
  };
}
function canLeave(r) {
  if (editor.value && !r.edit && editorRef.value && !editorRef.value.leave())
    return false;
  if (!playing.value || r.task === session.value?.id) return true;
  if (!ending.value && session.value?.mode === "模拟考试") {
    const s = session.value;
    if (
      !confirm(
        s.grading
          ? "暂时离开考后自评？已完成的自评会保存。"
          : "暂时离开考试？已答 " +
              (s.count +
                (taskNow()?.papers?.size || 0) +
                (taskNow()?.deferred?.size || 0)) +
              " / " +
              s.ids.length +
              " 题，剩余 " +
              left.value +
              " 秒。离开后继续计时，当前答案将保存。",
      )
    )
      return false;
  }
  if (playing.value && session.value && !saving.value) persist();
  if (pending.value) sync(false);
  return true;
}
let renderId = 0;
async function restorePage(r, reverse) {
  const id = ++renderId;
  const wasEditor = !!editor.value,
    wasPreview = !!preview.value;
  const old = page.value,
    wasPlaying = playing.value;
  if (modal && !r.modal) {
    if (modal === "update") later();
    if (modal === "unlock") {
      promptUnlock.value = false;
      pass.value = "";
    }
    if (modal === "bind") confirmation.value = null;
    modal = "";
  }
  if (!r.edit) editor.value = null;
  page.value = r.page;
  playing.value = !!r.task && session.value?.id === r.task;
  settingsOpen.value = !!r.settings;
  guideOpen.value = !!r.guide;
  preview.value =
    r.preview && r.preview === previewFile?.id ? previewFile.data : null;
  details.value =
    r.log && r.log === logEntry?.id && current.value === r.bank
      ? logEntry.data
      : null;
  if (
    !playing.value &&
    pendingRefresh.value &&
    !writing.value &&
    !saving.value
  ) {
    await reload();
  }
  await nextTick();
  if (id !== renderId) return;
  const main = document.querySelector("main");
  if (
    (old !== r.page ||
      wasPlaying !== playing.value ||
      wasEditor !== !!r.edit ||
      wasPreview !== !!preview.value) &&
    prefs.themeAnimation &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const x =
      wasPlaying ||
      playing.value ||
      r.preview ||
      wasPreview ||
      wasEditor ||
      r.edit
        ? reverse
          ? -14
          : 14
        : 0;
    main?.animate(
      [
        { opacity: 0.65, transform: "translateX(" + x + "px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 190, easing: "ease-out" },
    );
  }
  if (r.y != null) window.scrollTo(0, r.y);
  else if (r.log) document.getElementById("study-log")?.scrollIntoView();
  else if (r.settings)
    document.getElementById("cloud")?.scrollIntoView({ block: "start" });
  else window.scrollTo(0, 0);
}
const routes = navigation(snapshot, restorePage, canLeave);
provide("openMenu", (dismiss) => {
  const ok = routes.openMenu(async () => {
    try {
      await dismiss();
    } finally {
      menuOpen.value = false;
    }
  });
  if (ok) menuOpen.value = true;
  return ok;
});
function go(i, task = false, replace = false) {
  const id = task ? session.value?.id : null;
  if (
    i === page.value &&
    !editor.value &&
    !settingsOpen.value &&
    !details.value &&
    !preview.value &&
    !!id === playing.value
  )
    return;
  routes.move({ page: i, task: id, bank: current.value }, replace);
}
function openSettings() {
  if (!settingsOpen.value) routes.move({ page: 4, settings: true });
  else routes.back(guideOpen.value ? 2 : 1);
}
function toggleGuide(value) {
  if (value) routes.move({ ...snapshot(), guide: true, y: scrollY });
  else routes.back();
}
watch(
  [
    () => session.value?.id,
    () => session.value?.i,
    () => session.value?.grading,
  ],
  () => (revealed.value = false),
  { flush: "sync" },
);
function download(blob, file) {
  const a = document.createElement("a");
  a.download = file;
  a.href = URL.createObjectURL(blob instanceof Blob ? blob : new Blob([blob]));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function readFile(e, fn) {
  const f = e.target.files[0];
  e.target.value = "";
  if (f) fn(f);
}
const sheet = ref(""),
  sheetDialog = ref();
let gripY;
function gripStart(e) {
  gripY = e.clientY;
  e.target.setPointerCapture(e.pointerId);
}
function gripEnd(e) {
  if (e.clientY - gripY > 65) dismissSheet();
}
function outsideSheet(e) {
  if (e.target !== sheetDialog.value) return;
  const r = e.target.getBoundingClientRect();
  if (
    e.clientX < r.left ||
    e.clientX > r.right ||
    e.clientY < r.top ||
    e.clientY > r.bottom
  )
    dismissSheet();
}
let afterSheet;
function showSheet(type) {
  if (
    sheet.value ||
    !routes.openMenu(() => {
      sheetDialog.value?.close();
      sheet.value = "";
      menuOpen.value = false;
      const action = afterSheet;
      afterSheet = null;
      if (action) nextTick(action);
    })
  )
    return;
  menuOpen.value = true;
  sheet.value = type;
  nextTick(() => sheetDialog.value?.showModal());
}
function dismissSheet(action) {
  if (!sheet.value || afterSheet) return;
  afterSheet = action || (() => {});
  window.history.back();
}
async function transferBinding(info, value, options) {
  if (syncing.value) throw Error("请等待当前同步完成");
  if (options.remember && options.local && options.local.length < 10)
    throw Error("本地密码至少 10 个字符");
  if (bound.value && bound.value.identity !== info.identity) {
    await forget(true);
    if (bound.value) throw Error("未更换绑定");
  }
  const previous = [
    remember.value,
    usePassword.value,
    config.value.auto,
    boardEnabled.value,
  ];
  syncing.value = "正在绑定";
  try {
    remember.value = options.remember;
    usePassword.value = options.remember && !!options.local;
    pass.value = options.local;
    config.value.auto = options.auto;
    boardEnabled.value = options.board;
    await storeBinding(info, value);
  } catch (e) {
    [remember.value, usePassword.value, config.value.auto, boardEnabled.value] =
      previous;
    throw e;
  } finally {
    pass.value = "";
    syncing.value = "";
  }
  await completeBinding();
}
async function completeBinding() {
  if (await sync()) {
    if (page.value === 4 && settingsOpen.value && !sheet.value && !modal)
      openSettings();
    message(
      stats.value?.boardStatus?.includes("待重试")
        ? "已同步，仓库首页更新待重试"
        : "绑定成功，已同步",
    );
  } else if (bound.value && !paused.value)
    message("仓库已绑定，首次同步未完成。" + (conflict.value || "请稍后重试"));
}
function openFile(file, source) {
  safe("正在校验题库", async () => {
    if (!file) throw Error("请选择题库文件");
    const quota = await navigator.storage?.estimate?.();
    if (quota?.quota && file.size > quota.quota - quota.usage)
      throw Error("设备可用空间不足，请先清理缓存");
    const task = uid();
    let p;
    try {
      p = await job(
        "parse",
        { file, config: { task } },
        (step) => (busy.value = step),
      );
    } catch (e) {
      await dropImport(task);
      throw e;
    }
    if (previewFile) await dropImport(previewFile.data.task);
    p.task = task;
    p.source = source;
    p.fileSize = file.size;
    p.mediaCount = ids(p.qs).length;
    mergeNew.value = true;
    target.value =
      (source &&
        active.value.find((s) => s.bank.source?.id === source.id)?.b) ||
      active.value.find((s) =>
        p.meta[7]
          ? s.b === p.meta[7] || (source && name(s) === p.meta[0])
          : name(s) === p.meta[0],
      )?.b ||
      "";
    strategy.value = target.value ? "更新" : "新建";
    idx.value = 0;
    if (page.value !== 1) {
      go(1);
      if (page.value !== 1) return;
    }
    previewFile = { id: uid(), data: p };
    routes.move({ page: 1, preview: previewFile.id });
  });
}
function cancelImport() {
  const task = preview.value?.task;
  previewFile = null;
  routes.back();
  dropImport(task).catch(() => message("临时资源将在下次清理"));
}
const previewQuestion = shallowRef();
const fuzzyBook = ref(false);
const bookTitle = computed(() => (fuzzyBook.value ? "模糊题集" : "错题集"));
const isFuzzy = (v) => v.rating === "fuzzy" && !v.fuzzyDismissed;
const wrongRows = computed(() =>
  questions.value.filter((x) =>
    fuzzyBook.value ? isFuzzy(state(x)) : state(x).wrong,
  ),
);
function openBook(fuzzy) {
  fuzzyBook.value = fuzzy;
  go(5);
}
const defaultFilters = () => ({
  group: "",
  query: "",
  kind: "",
  notes: false,
  limit: 30,
  open: "",
});
const reviewFilters = ref([defaultFilters(), defaultFilters()]);
const wrongFilters = computed(
  () => reviewFilters.value[Number(fuzzyBook.value)],
);
watch(current, () => {
  fuzzyBook.value = false;
  reviewFilters.value = [defaultFilters(), defaultFilters()];
});
function note(id) {
  tick.value;
  return bank.value?.notes.get(id)?.value || "";
}
function writer(id) {
  const owner = bank.value;
  return async (value) => {
    try {
      const e = event(owner.b, "note", { q: id, value });
      e.time = Math.max(e.time, (owner.notes.get(id)?.time || 0) + 1);
      await record(e, undefined, owner);
    } catch (err) {
      message("备注保存失败：" + err.message);
      throw err;
    }
  };
}
function removeWrong(x) {
  if (
    confirm("将这道题移出" + bookTitle.value + "？答题记录和个人备注会保留。")
  )
    safe("移出" + bookTitle.value, () =>
      action("dismiss", { q: x.id, fuzzy: fuzzyBook.value }),
    );
}
const exportOptions = ref({}),
  subset = shallowRef([]);
function prepareWrong(rows) {
  subset.value = rows;
  exportOptions.value = {
    filtered: !!rows.length && rows.length !== wrongRows.value.length,
    format: "xlsx",
    answers: true,
    solutions: true,
    images: true,
    notes: true,
  };
  showSheet("wrong");
}
function exportWrong() {
  const opts = exportOptions.value,
    pack = opts.format === "praxis";
  const pool = opts.filtered ? subset.value : wrongRows.value;
  const title = name(bank.value) + "_" + bookTitle.value;
  const meta = [
    title,
    "",
    bank.value.bank.meta[2] || "",
    "",
    "",
    "",
    "",
    uid(),
    "3",
    groupName.value,
    [...new Set(pool.map((x) => x.c))],
  ];
  const clean = (text) =>
    pack || opts.images
      ? text
      : (text || "").replace(imagePattern, "【图片已省略】");
  const qs = pool.map((x) => ({
    id: uid(),
    n: x.n,
    c: x.c,
    k: x.k,
    t: clean(x.t),
    o: x.o.map(clean),
    a: pack || opts.answers ? clean(x.a) : "",
    ax: pack || opts.answers ? clean(x.ax) : "",
    x: opts.solutions ? clean(x.x) : "",
    ...(opts.notes ? { personal: note(x.id) } : {}),
  }));
  const date = new Date();
  const stamp = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
  dismissSheet(() =>
    safe("导出" + bookTitle.value, async () => {
      await collect(
        ids(qs),
        undefined,
        (i, n) => (busy.value = "补齐图片 " + i + "/" + n),
      );
      download(
        await job(pack ? "package" : "export", { meta, qs }),
        title + "_" + stamp + "." + opts.format,
      );
    }),
  );
}
function exportBook(s, format = "xlsx") {
  safe("准备题库文件", async () => {
    const qs = await loadParts(s.bank.parts);
    await collect(
      ids(qs),
      undefined,
      (i, n) => (busy.value = "补齐图片 " + i + "/" + n),
    );
    download(
      await job(format === "xlsx" ? "export" : "package", {
        meta: s.bank.meta,
        qs,
      }),
      name(s) + "." + format,
    );
  });
}
function manageBank(s = null, pre = false) {
  safe("加载编辑器", async () => {
    const item = pre ? preview.value : s?.bank;
    const qs = pre ? item.qs : s ? await loadParts(item.parts) : [];
    const meta = structuredClone(item?.meta || Array(10).fill(""));
    meta[9] ||= "章节";
    meta[10] = [
      ...new Set(
        [...(meta[10] || []), ...qs.map((q) => q.c)].filter(
          (g) => g && g !== "未分组",
        ),
      ),
    ];
    const data = {
      bank: s?.b,
      parent: s?.bank.id,
      source: item?.source,
      preview: pre,
      qs,
      meta,
      issues: item?.issues || [],
      trash: s?.bank.trashParts ? await loadParts(s.bank.trashParts) : [],
      key: pre ? "import-" + item.fingerprint : s?.bank.id || "new",
    };
    routes.move({ ...snapshot(), page: 1, edit: data.key, y: 0 });
    editor.value = data;
  });
}
async function applyEditor(data, warnings) {
  const { meta, qs, bank: b, parent, source, trash } = data;
  meta[8] = "3";
  meta[9] = meta[9]?.trim() || "章节";
  if (data.preview) {
    if (!qs.length) throw Error("请先添加题目");
    previewFile.data = {
      ...preview.value,
      meta,
      qs,
      mediaCount: ids(qs).length,
      issues: [],
      errors: [],
      warnings: [...(preview.value.fileWarnings || []), ...warnings],
      duplicates: duplicates(qs),
    };
    idx.value = 0;
    return;
  }
  if (b && catalog.value.find((x) => x.b === b)?.bank.id !== parent)
    throw Error("题库版本已变化，请先重新打开");
  await saveBook(meta, qs, b, parent, source, trash, true);
}
async function saveBook(
  meta,
  qs,
  b = uid(),
  parent = "",
  source = undefined,
  trash = [],
  editingBank = false,
) {
  meta = [...meta];
  meta[7] = b;
  const media = ids([...qs, ...trash]);
  const mediaParts = media.length ? await job("save", { qs: media }) : [];
  const trashParts = trash.length ? await job("save", { qs: trash }) : [];
  for (let i = 0; i < media.length; i += 64)
    await Promise.all(
      media.slice(i, i + 64).map((h) => mark(h, { permanent: true })),
    );
  const importedNotes = [],
    bankById = catalog.value.find((s) => s.b === b);
  qs = qs.map((q) => {
    if (!q.personal) return q;
    const { personal, ...clean } = q;
    if (!parent || !bankById?.notes.get(q.id))
      importedNotes.push(event(b, "note", { q: q.id, value: personal }));
    return clean;
  });
  const parts = await job("save", { qs });
  await insert([
    event(b, "bank", {
      meta,
      mediaParts,
      trashParts,
      parts,
      parent,
      count: qs.length,
      aliases: duplicates(qs).aliases,
      ...(!parent ? { merge: mergeNew.value } : {}),
      ...(source ? { source } : {}),
    }),
    ...importedNotes,
  ]);
  await reload(b);
  changed();
  const staged = previewFile?.data.task;
  previewFile = null;
  if (staged) await dropImport(staged);
  if (!editingBank) go(0, false, true);
  sync(false);
  message("已保存 " + qs.length + " 道题");
}
function commit() {
  safe("正在分片保存", async () => {
    let { qs, meta, source } = preview.value;
    if (strategy.value === "新建") return saveBook(meta, qs, uid(), "", source);
    const s = active.value.find((x) => x.b === target.value);
    if (!s) throw Error("请选择目标题库");
    const old = await loadParts(s.bank.parts),
      map = new Map(),
      matches = new Map(),
      used = new Set();
    for (const q of old) {
      const key = JSON.stringify([q.k, q.t, q.o]);
      const code = JSON.stringify([q.c, q.n, q.k]);
      map.set(code, map.has(code) ? null : q);
      matches.set(key, matches.has(key) ? null : q);
    }
    const idMap = new Map(old.map((q) => [q.id, q]));
    let modified = 0,
      added = 0;
    const next = qs.map((q) => {
      const key = JSON.stringify([q.k, q.t, q.o]),
        same = map.get(JSON.stringify([q.c, q.n, q.k]));
      const prev =
        idMap.get(q.id) ||
        matches.get(key) ||
        (same && same.t === q.t ? same : null);
      if (matches.has(key) && !prev)
        throw Error("重复题目无法唯一匹配，请检查章节和题号");
      if (!prev) {
        added++;
        return q;
      }
      if (used.has(prev.id))
        throw Error("多行匹配到同一道旧题，请检查重复题目");
      used.add(prev.id);
      if (strategy.value === "追加") return prev;
      if (
        prev.a !== q.a ||
        prev.t !== q.t ||
        JSON.stringify(prev.o) !== JSON.stringify(q.o) ||
        prev.k !== q.k
      ) {
        modified++;
        return { ...q, id: uid() };
      }
      return { ...q, id: prev.id };
    });
    const keep =
      strategy.value === "完整替换" ? [] : old.filter((q) => !used.has(q.id));
    if (
      !confirm(
        "新增 " +
          added +
          " 题，修改后重新学习 " +
          modified +
          " 题，移除 " +
          (old.length - used.size - keep.length) +
          " 题。确认保存？",
      )
    )
      return;
    const nextIds = new Set(next.map((q) => q.id));
    await saveBook(
      strategy.value === "追加" ? s.bank.meta : meta,
      [...next, ...keep],
      s.b,
      s.bank.id,
      strategy.value === "追加" ? undefined : source,
      [
        ...(s.bank.trashParts ? await loadParts(s.bank.trashParts) : []),
        ...(strategy.value === "完整替换"
          ? old.filter((q) => !used.has(q.id))
          : []),
      ].filter((q) => !nextIds.has(q.id)),
    );
  });
}
function backup() {
  safe("生成完整备份", async () => {
    await collect(
      await allIds(),
      undefined,
      (i, n) => (busy.value = "备份图片 " + i + "/" + n),
    );
    download(await job("backup"), "Praxis-" + Date.now() + ".json.gz");
  });
}
function restore(file) {
  if (confirm("把备份题库和记录合并到本机？"))
    safe("校验备份", async () => {
      await job("restore", { file });
      await reload();
      changed();
      message("已恢复备份");
    });
}

const tasks = computed(() => {
  tick.value;
  return [...(bank.value?.tasks.values() || [])]
    .filter(
      (t) =>
        t.round === bank.value.round &&
        t.id !== session.value?.id &&
        (t.count < t.total || t.deferred?.size),
    )
    .sort((a, b) => (b.touched || b.time) - (a.touched || a.time));
});
async function resume(task) {
  if (session.value && !confirm("切换到这份练习？")) return;
  await select(bank.value, task);
  if (!session.value) return message("原练习已无待答题目");
  await continueSession();
}
async function focusTask() {
  const s = session.value;
  if (!s || !bank.value.tasks.has(s.id)) return;
  const owner = bank.value;
  const e = event(current.value, "focus", {
    epoch: s.epoch,
    session: s.id,
    cursor: s.ids[s.i],
    ordinal: ordinals.value[s.i],
  });
  await insert([e]);
  pending.value++;
  changed();
  owner.lastStudy = { id: s.id, time: e.time };
  const t = owner.tasks.get(s.id);
  if (!t) return;
  t.touched = e.time;
  t.cursor = e.cursor;
  t.cursorTime = e.time;
  t.cursorOrdinal = e.ordinal;
  if (s.mode === "背题模式") (t.viewed ??= new Set()).add(e.cursor);
}
async function continueSession() {
  if (!session.value || playing.value) return;
  go(2, true);
  await persist();
  await focusTask();
}
const modes = [
  "顺序练习",
  "随机练习",
  "未刷练习",
  "错题训练",
  "收藏练习",
  "到期复习",
  "背题模式",
  "模拟考试",
  "智能记忆",
];
const symbols = [
  BookOpen,
  Shuffle,
  Layers,
  CircleAlert,
  Star,
  CalendarDays,
  Target,
  GraduationCap,
  BookOpen,
];
const lookup = computed(() => new Map(questions.value.map((q) => [q.id, q])));
const q = computed(() => lookup.value.get(session.value?.ids[session.value.i]));
const exam = computed(
  () => session.value?.mode === "模拟考试" && !session.value.grading,
);
const examReport = shallowRef(),
  reportIndex = ref(0);
const taskNow = () => bank.value?.tasks.get(session.value?.id);
const ordinals = computed(() => {
  const seen = new Map();
  return session.value.ids.map((id) => {
    const n = seen.get(id) || 0;
    seen.set(id, n + 1);
    return n;
  });
});
function slot(i) {
  const s = session.value,
    id = s.ids[i],
    t = taskNow(),
    ord = ordinals.value[i];
  return {
    id,
    ord,
    key: id + "/" + ord,
    a: t?.answers?.get(id)?.[ord],
    paper: t?.papers?.get(id),
    deferred: t?.deferred?.has(id),
  };
}
function slotDraft(i) {
  const s = session.value;
  return i === s.i
    ? { pick: pick.value, revealed: revealed.value }
    : s.drafts?.[slot(i).key];
}
function saveDraft() {
  const s = session.value,
    { key, a } = slot(s.i);
  if (
    !a &&
    (pick.value || revealed.value) &&
    !(exam.value && pick.value === slot(s.i).paper)
  )
    (s.drafts ??= {})[key] = slotDraft(s.i);
  else if (s.drafts) delete s.drafts[key];
}
function restoreSlot(i) {
  const s = session.value,
    { key, a, paper } = slot(i);
  s.i = i;
  const d = s.drafts?.[key];
  pick.value = a?.pick ?? d?.pick ?? paper ?? "";
  revealed.value = !!d?.revealed;
  result.value = a?.ok ?? null;
}
function pendingAt(i) {
  const s = session.value,
    t = taskNow();
  if (s.mode === "背题模式") return i !== s.i && !t.viewed?.has(s.ids[i]);
  const { a, paper, deferred } = slot(i);
  return s.grading ? !!deferred : !a && paper == null && !deferred;
}
function nextOpen() {
  const s = session.value;
  for (let n = 1; n <= s.ids.length; n++) {
    const i = (s.i + n) % s.ids.length;
    if (pendingAt(i)) return i;
  }
  return -1;
}
const cards = computed(() => {
  tick.value;
  const s = session.value,
    t = taskNow(),
    back = s.mode === "背题模式";
  let base = 0;
  return s.ids.map((id, i) => {
    const { ord, a, paper, deferred } = slot(i),
      q = lookup.value.get(id),
      d = slotDraft(i);
    const group = ord
      ? "巩固"
      : s.mode === "今日任务"
        ? base++ < s.freshCount
          ? "新题"
          : "复习"
        : ["随机练习", "模拟考试"].includes(s.mode)
          ? ""
          : q?.c;
    const marked = !!s.flags?.[id];
    const status = back
      ? t.viewed?.has(id) || i === s.i
        ? "已查看"
        : "未查看"
      : exam.value
        ? marked
          ? "待检查"
          : deferred
            ? "待自评"
            : paper != null || a
              ? "已答"
              : d?.pick
                ? "草稿"
                : "未答"
        : a
          ? a.subjective
            ? ratings[a.rating]
            : a.multi || (a.ok ? "正确" : "错误")
          : deferred
            ? "待自评"
            : d?.pick || d?.revealed
              ? "草稿"
              : "未答";
    return {
      i,
      group,
      status,
      star: !!state(q).star,
      done: back ? status === "已查看" : !!a || paper != null || !!deferred,
      wrong: !exam.value && a && !a.ok,
      objective: !exam.value && a && !a.subjective,
      right: !exam.value && a?.ok && !a.subjective,
      disabled: s.grading && !deferred && !a,
    };
  });
});
async function jump(i) {
  const s = session.value;
  if (!s || saving.value || ending.value || i === s.i) return;
  if (s.mode === "背题模式") (taskNow().viewed ??= new Set()).add(s.ids[s.i]);
  saveDraft();
  s.jumped = true;
  restoreSlot(i);
  await persist();
  await focusTask();
}
function flag() {
  const s = session.value;
  (s.flags ??= {})[q.value.id] = !s.flags?.[q.value.id];
  persist();
}
function requestFinish() {
  const s = session.value;
  if (!s || saving.value || ending.value) return;
  const left = cards.value.filter((x) => !x.done).length;
  if (s.grading && nextOpen() >= 0) return message("请先完成简答题自评");
  if (
    left &&
    !s.grading &&
    !confirm(
      "还有 " +
        left +
        " 题未完成。确定" +
        (exam.value ? "交卷" : "结束练习") +
        "？取消可继续作答。",
    )
  )
    return;
  endExam();
}
async function examRecall() {
  const s = session.value;
  if (saving.value || ending.value || !exam.value || q.value.k !== 4) return;
  saving.value = true;
  try {
    if (!slot(s.i).deferred)
      await action("defer", { session: s.id, q: q.value.id, position: s.i });
    if (!s.oral?.includes(s.i)) (s.oral ??= []).push(s.i);
    await next();
  } finally {
    saving.value = false;
  }
}
const ending = ref(false);
async function endExam() {
  if (ending.value || settling) return;
  if (sheet.value === "card") {
    dismissSheet(endExam);
    return;
  }
  ending.value = true;
  try {
    const s = session.value;
    if (exam.value) {
      const t = taskNow(),
        batch = [];
      for (const [i, id] of s.ids.entries()) {
        const pick = t.papers?.get(id);
        if (pick == null || t.completed?.has(id)) continue;
        const x = lookup.value.get(id),
          ok = correct(x, pick);
        batch.push(
          event(current.value, "answer", {
            epoch: s.epoch,
            round: s.round,
            ordinal: 0,
            q: id,
            session: s.id,
            mode: s.mode,
            position: i,
            pick,
            ok,
            rating: ok ? "known" : "forgotten",
            day: dayKey(Date.now()),
            reviewPolicy: 1,
            subjective: false,
            multi: x.k === 1 ? marking(x.a, pick).category : undefined,
          }),
        );
      }
      if (batch.length) {
        await insert(batch);
        for (const e of batch) apply(bank.value, e);
        pending.value += batch.length;
        changed();
        tick.value++;
        s.hits = t.hits;
        s.count = t.count;
      }
    }
    if (s.mode === "模拟考试" && !s.grading) {
      s.oral = s.ids.flatMap((id, i) =>
        taskNow().deferred?.has(id) ? [i] : [],
      );
    }
    if (s?.oral?.length && !s.grading) {
      await action("grading", { session: s.id });
      s.grading = true;
      s.i = s.oral.shift();
      pick.value = "";
      result.value = null;
      go(2, true);
      await persist();
    } else await finish();
  } finally {
    ending.value = false;
  }
}
const shown = computed(
  () => result.value !== null || session.value?.mode === "背题模式",
);
const answer = computed(() =>
  q.value?.k === 2 ? q.value.o[ABC.indexOf(q.value.a)] : q.value?.a,
);
const left = computed(() =>
  Math.max(0, Math.ceil(((session.value?.until || 0) - now.value) / 1000)),
);
async function persist() {
  writing.value++;
  try {
    await savePosition();
  } finally {
    writing.value--;
  }
}
function snapshotPosition(s) {
  return JSON.parse(
    JSON.stringify({
      ...s,
      ids: undefined,
      inserts: undefined,
      question: s.ids[s.i],
      revealed: revealed.value,
      pick: pick.value,
      result: result.value,
      savedAt: Date.now(),
    }),
  );
}
async function savePosition() {
  const s = session.value,
    b = current.value;
  if (!s || settling) return;
  saveDraft();
  const position = snapshotPosition(s);
  localStorage[bankKey] = b;
  const d = await db,
    tx = d.transaction("settings", "readwrite");
  tx.store.put(position, "session/" + b);
  tx.store.put(position, "draft/" + s.id);
  await tx.done;
}
function revealAnswer() {
  revealed.value = true;
  persist();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && playing.value && !saving.value) persist();
});
async function start(mode, one, custom) {
  now.value = Date.now();
  let pool = one
    ? [one]
    : [
        ...(custom ||
          (page.value !== 2 || mode === "今日任务"
            ? questions.value
            : filtered.value)),
      ];
  const filter = {
    错题训练: (v) => v.wrong,
    未刷练习: (v) => v.round !== bank.value.round,
    收藏练习: (v) => v.star,
    到期复习: (v) => isDue(v, day.value),
    会: (v) => v.rating === "known",
    不会: (v) => v.rating === "forgotten",
    模糊: isFuzzy,
    顽固题: (v) => v.need && v.repeats >= 5,
  };
  if (filter[mode]) pool = pool.filter((x) => filter[mode](state(x)));
  if (mode === "每日新题")
    pool = dailyPool(pool, state, bank.value.round, dailyRemaining.value);
  if (mode === "今日任务") {
    const review = pool
      .filter((x) => isDue(state(x), day.value))
      .sort((a, b) => state(a).due - state(b).due)
      .slice(
        0,
        Math.max(0, bank.value.plan.review - memory.value.today.review),
      );
    const newRows = dailyPool(
      pool,
      state,
      bank.value.round,
      dailyRemaining.value,
    );
    pool = [...new Set([...newRows, ...review])];
  }
  if (["随机练习", "模拟考试"].includes(mode)) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    pool = pool.slice(0, Math.max(1, +limit.value || 25));
  }
  if (!pool.length) return message("当前范围没有符合条件的题目");
  if (
    session.value &&
    !confirm("开始新练习？当前进度将保留在其他未完成练习中。")
  )
    return;
  session.value = {
    id: uid(),
    version: bank.value.bank.id,
    epoch: bank.value.epoch,
    round: bank.value.round,
    mode,
    freshCount:
      mode === "今日任务"
        ? pool.filter((x) => !state(x).count).length
        : undefined,
    range:
      page.value === 2 && !custom && !one
        ? [chapter.value, kind.value, query.value]
        : undefined,
    scope:
      page.value === 2 && !custom && !one
        ? [
            chapter.value,
            kind.value === "" ? "" : kinds[kind.value],
            query.value,
          ]
            .filter(Boolean)
            .join(" · ")
        : "",
    i: 0,
    ids: pool.map((q) => q.id),
    hits: 0,
    subjective: 0,
    count: 0,
    until:
      mode === "模拟考试"
        ? Date.now() + Math.max(1, +minutes.value || 30) * 60000
        : 0,
  };
  session.value.baseTotal = pool.length;
  const { ids, ...task } = session.value;
  if (task.range) task.range = [...task.range];
  const list = Array.from(ids);
  await (await db).put("settings", list, "list/" + task.id);
  {
    const parts = await job("save", { qs: list });
    const e = event(current.value, "task", {
      ...task,
      parts,
      total: list.length,
      firstViewed: mode === "背题模式" ? list[0] : undefined,
    });
    e.id = task.id;
    await insert([e]);
    bank.value.tasks.set(e.id, e);
    if (mode === "背题模式") e.viewed = new Set([list[0]]);
    bank.value.lastStudy = { id: e.id, time: e.time };
    pending.value++;
    changed();
  }
  pick.value = "";
  result.value = null;
  go(2, true);
  await persist();
}
const canMark = computed(
  () => q.value?.k <= 2 && !exam.value && session.value?.mode !== "背题模式",
);
const marked = computed(() => {
  const s = session.value;
  return shown.value ? isFuzzy(state(q.value)) : !!s.marks?.[slot(s.i).key];
});
const editableMark = computed(() => {
  if (!shown.value) return true;
  const id = state(q.value).choice?.id;
  return !!id && id === slot(session.value.i).a?.id;
});
async function toggleMark() {
  if (saving.value || ending.value || !editableMark.value) return;
  stopAuto();
  const s = session.value,
    { key, a, ord } = slot(s.i);
  if (!shown.value) {
    if (marked.value) delete s.marks[key];
    else (s.marks ??= {})[key] = true;
    await persist();
    return;
  }
  saving.value = true;
  try {
    await safe("修改模糊标记", () =>
      action("confidence", {
        q: q.value.id,
        target: a.id,
        task: s.id,
        ordinal: ord,
        value: !marked.value,
      }),
    );
  } finally {
    saving.value = false;
  }
}
function choose(letter) {
  if (shown.value || saving.value || ending.value || !playing.value) return;
  pick.value =
    q.value.k === 1
      ? pick.value.includes(letter)
        ? pick.value.replace(letter, "")
        : [...pick.value, letter].sort().join("")
      : letter;
  if (q.value.k !== 1) submit();
  else persist();
}
async function submit(rating) {
  if (
    !playing.value ||
    ending.value ||
    saving.value ||
    result.value !== null ||
    (!rating && !pick.value.trim())
  )
    return;
  const s = session.value,
    x = q.value,
    subjective = x.k === 4,
    ok = subjective ? rating === "known" : correct(x, pick.value);
  rating =
    rating ||
    (canMark.value && marked.value ? "fuzzy" : ok ? "known" : "forgotten");
  const today = dayKey(Date.now()),
    v = forecast(state(x), rating, today);
  const insertAt =
    practiceModes.includes(s.mode) &&
    v.need &&
    v.repeats < 5 &&
    s.ids.length - s.i > 1
      ? Math.min(s.ids.length, s.i + 1 + v.gap)
      : null;
  saving.value = true;
  try {
    if (exam.value) {
      await action("examPick", { session: s.id, q: x.id, pick: pick.value });
      if (s.drafts) delete s.drafts[slot(s.i).key];
      await next();
      return;
    }
    const count = s.count + 1,
      hits = s.hits + Number(!subjective && ok),
      selfCount = (s.subjective || 0) + Number(subjective);
    const eventData = event(current.value, "answer", {
      epoch: s.epoch,
      ordinal: bank.value.tasks.get(s.id)?.completed?.get(x.id) || 0,
      choice: canMark.value || undefined,
      multi: x.k === 1 ? marking(x.a, pick.value).category : undefined,
      round: s.round,
      q: x.id,
      ok,
      rating,
      subjective,
      day: today,
      insertAt,
      mode: s.mode,
      reviewPolicy: 1,
      pick: subjective ? ratings[rating] : pick.value,
      session: s.id,
      position: s.i,
      count,
      hits,
      selfCount,
    });
    const { ids, inserts, ...position } = s;
    await record(
      eventData,
      JSON.parse(
        JSON.stringify({
          ...position,
          question: x.id,
          savedAt: eventData.time,
          revealed: revealed.value,
          count,
          hits,
          subjective: selfCount,
          pick: pick.value,
          result: ok,
        }),
      ),
    );
    if (session.value !== s) return;
    if (insertAt !== null) s.ids.splice(insertAt, 0, x.id);
    Object.assign(s, { count, hits, subjective: selfCount });
    result.value = ok;
    if (subjective) await next();
    else if (ok && rating !== "fuzzy") scheduleNext();
    else if (practice.value.align) {
      const key = frame.value;
      nextTick(() => {
        if (key === frame.value && !menuOpen.value)
          questionCard.value
            ?.querySelector("aside")
            ?.scrollIntoView({ block: "nearest" });
      });
    }
  } catch (err) {
    message("保存失败：" + err.message);
  } finally {
    saving.value = false;
    if (!playing.value && pendingRefresh.value) await reload();
  }
}
async function next() {
  stopAuto();
  if (!session.value || (!exam.value && !shown.value && q.value?.k !== 4))
    return;
  const s = session.value;
  if (s.mode === "背题模式") (taskNow().viewed ??= new Set()).add(s.ids[s.i]);
  const i = nextOpen();
  if (i < 0) {
    if (exam.value && taskNow().papers?.size) {
      await persist();
      showSheet("card");
      return;
    }
    return endExam();
  }
  const key = spaceName + "/advance";
  const marker = JSON.stringify([s.id, s.i, s.ids[s.i], s.count]);
  if (result.value != null) {
    try {
      sessionStorage.setItem(key, marker);
    } catch {
      /* Storage may be full. */
    }
  }
  restoreSlot(i);
  if (s.grading) s.oral = s.oral.filter((j) => j !== i);
  await persist();
  if (sessionStorage.getItem(key) === marker) sessionStorage.removeItem(key);
  if (s.mode === "背题模式") await focusTask();
}
let settling = false;
async function finish() {
  const s = session.value;
  if (!s || settling) return;
  settling = true;
  writing.value++;
  try {
    stopAuto();
    if (s.mode === "背题模式") {
      await action("close", { session: s.id });
    }
    if (s.mode !== "背题模式")
      await action("score", {
        session: s.id,
        mode: s.mode,
        hits: s.hits,
        count: s.count,
        total: Math.max(s.count, s.ids.length),
        subjective: s.subjective || 0,
      });
    if (s.mode === "模拟考试") {
      s.grading = true;
      examReport.value = cards.value.map((r) => {
        const { a, id } = slot(r.i),
          x = lookup.value.get(id);
        return {
          ...r,
          disabled: false,
          id,
          question: x.t,
          pick: a?.pick,
          answer: (x.k === 2 ? x.o[ABC.indexOf(x.a)] : x.a) + (x.ax || ""),
          explanation: x.x,
        };
      });
      reportIndex.value = 0;
    }
    bank.value.tasks.delete(s.id);
    session.value = null;
    result.value = null;
    pick.value = "";
    go(3, false, true);
    if (s.mode === "模拟考试") nextTick(() => showSheet("report"));
    if (pendingRefresh.value) await reload();
    if (config.value.auto) sync(false);
  } finally {
    settling = false;
    writing.value--;
  }
}
const homeLabel = computed(() => {
  const s = session.value;
  if (!s)
    return !missing.value.length
      ? "开始新一轮"
      : done.value
        ? "继续顺序刷题"
        : "开始顺序刷题";
  return (
    {
      背题模式: "继续背题",
      模拟考试: s.grading ? "继续自评" : "继续考试",
      今日任务: "继续今日任务",
      智能记忆: "继续学习",
    }[s.mode] || "继续刷题"
  );
});
const opening = ref(false);
async function homeStart() {
  if (opening.value || saving.value || !bank.value) return;
  opening.value = true;
  try {
    if (session.value) return await continueSession();
    if (!missing.value.length) {
      if (!confirm("本轮已全部完成。保留历史和收藏，开始新一轮顺序刷题？"))
        return;
      await action("round");
    }
    await start("顺序练习", null, missing.value);
  } catch (e) {
    message(e.message);
  } finally {
    opening.value = false;
  }
}
function reset(type) {
  if (
    confirm(
      type === "reset"
        ? "确认清空本题库的学习进度和收藏？"
        : "开始新一轮？保留历史和收藏。",
    )
  ) {
    session.value = null;
    db.then((d) => d.delete("settings", "session/" + current.value));
    action(type);
  }
}
const draft = ref(""),
  remember = ref(true),
  usePassword = ref(false),
  editing = ref(false),
  showToken = ref(false),
  inspection = ref(),
  testResult = ref(false),
  confirmation = ref(),
  lastSync = ref(),
  syncDetails = ref(),
  promptUnlock = ref(false),
  conflict = ref(""),
  authMode = computed(() =>
    remember.value ? (usePassword.value ? "password" : "device") : "session",
  );
let retries = 0,
  retryTimer,
  lastAttempt = 0,
  followup = false,
  blocked = false;
watch(
  () =>
    waiting.value
      ? "update"
      : confirmation.value
        ? "bind"
        : promptUnlock.value
          ? "unlock"
          : "",
  (value) => {
    if (value && !modal) {
      routes.move({ ...snapshot(), modal: value, y: scrollY });
      modal = value;
    } else if (!value && modal) {
      modal = "";
      routes.back();
    }
  },
);
const online = ref(navigator.onLine);
window.addEventListener("online", () => (online.value = true));
window.addEventListener("offline", () => (online.value = false));
const paused = ref(false),
  canStop = ref(false),
  boardBusy = ref(false);
let activeSync, background;
function stopSync() {
  if (!activeSync) return;
  syncing.value = "正在停止";
  followup = false;
  activeSync.abort();
}
const cloudState = computed(() =>
  syncing.value
    ? "busy"
    : !bound.value
      ? "empty"
      : !online.value
        ? "offline"
        : !token.value
          ? syncStatus.value === "等待解锁"
            ? "locked"
            : "auth"
          : conflict.value
            ? "error"
            : paused.value || pending.value
              ? "pending"
              : lastSync.value
                ? "ok"
                : "pending",
);
const syncLabel = computed(
  () =>
    ({
      busy: "同步中",
      empty: "未绑定仓库",
      offline: "离线",
      locked: "等待解锁",
      auth: "未授权",
      pending: paused.value ? "已停止" : "待同步",
      error: "同步失败",
      ok: "已同步",
    })[cloudState.value],
);
const bindingStep = computed(() =>
  syncing.value.startsWith("正在")
    ? syncing.value
    : syncing.value.includes("README")
      ? "更新仓库首页…"
      : syncing.value.includes("上传")
        ? "上传本地数据…"
        : syncing.value.includes("读取")
          ? "读取云端数据…"
          : "正在同步…",
);
const recent = computed(() => {
  if (!lastSync.value) return "尚未同步";
  const m = Math.max(0, Math.floor((now.value - lastSync.value) / 60000));
  return (
    "上次同步 " +
    (m < 1
      ? "刚刚"
      : m < 60
        ? m + " 分钟前"
        : m < 1440
          ? Math.floor(m / 60) + " 小时前"
          : new Date(lastSync.value).toLocaleDateString())
  );
});
const cloudSummary = computed(
  () =>
    ({
      busy: canStop.value ? "点击停止同步" : "正在同步学习记录…",
      empty: "绑定个人仓库",
      offline: "进度已保存在本地",
      locked: "点击解锁",
      auth: "点击授权",
      pending: paused.value
        ? "点击继续同步"
        : pending.value
          ? pending.value + " 条记录待上传"
          : "点击立即同步",
      error: blocked ? "请检查同步设置" : "点击重试",
      ok: recent.value + " · 点击立即同步",
    })[cloudState.value],
);
function tapCloud() {
  if (activeSync) return stopSync();
  if (!loaded.value || syncing.value) return;
  if (!online.value) return message("当前离线，进度已保存在本地");
  if (cloudState.value === "locked") {
    promptUnlock.value = true;
    return;
  }
  if (!bound.value || !token.value || (blocked && !settingsOpen.value))
    return openCloud();
  sync();
}
async function inspectCloud() {
  await openCloud();
  const panel = syncDetails.value;
  if (panel) {
    panel.open = true;
    panel.scrollIntoView({ block: "center" });
  }
}
async function openCloud(tutorial = false) {
  if (page.value !== 4) {
    go(4);
    if (page.value !== 4) return;
    await nextTick();
  }
  if (!settingsOpen.value) openSettings();
  await nextTick();
  if (tutorial && !guideOpen.value) toggleGuide(true);
  document.getElementById("cloud")?.scrollIntoView({ block: "start" });
}
function cancelEdit() {
  draft.value = pass.value = "";
  showToken.value = editing.value = false;
  inspection.value = confirmation.value = null;
  remember.value = !!vault.value;
  usePassword.value =
    vault.value?.mode === "password" || !!(vault.value && !vault.value.mode);
}
watch(
  [() => config.value.url, () => config.value.branch, draft],
  () => (inspection.value = null),
);
async function readBinding() {
  const d = await db;
  diagnostic.value = null;
  promptUnlock.value = false;
  const b = await d.get("settings", "bound");
  const identity = await d.get("settings", "space");
  bound.value = b && identity ? { ...b, identity } : null;
  config.value = bound.value
    ? {
        url: b.repo,
        branch: b.branch,
        auto: (await d.get("settings", "config"))?.auto ?? true,
      }
    : { url: "", branch: "", auto: true };
  vault.value = await d.get("settings", "vault");
  boardEnabled.value =
    !bound.value?.public &&
    ((await d.get("settings", "board-enabled")) ?? true);
  boardTime.value = (await d.get("settings", "board-cache"))?.time;
  lastSync.value = await d.get("settings", "last-success");
  cancelEdit();
  if (!bound.value) {
    remember.value = true;
    syncStatus.value = "未绑定仓库";
    return;
  }
  if (!vault.value) {
    syncStatus.value = "等待授权";
    remember.value = false;
    return;
  }
  if (vault.value.mode !== "device") {
    syncStatus.value = "等待解锁";
    promptUnlock.value = true;
    return;
  }
  try {
    token.value = await recover(vault.value, "", identity);
    syncStatus.value = "已授权";
  } catch (e) {
    syncStatus.value = "请重新授权";
    editing.value = true;
    message(e.message);
  }
}
const branchChoices = ref([]);
watch(
  () => config.value.url,
  () => (branchChoices.value = []),
);
const diagnostic = ref(null);
function reportFailure(e) {
  const reason =
    e.name === "TimeoutError"
      ? "连接超时，请检查网络"
      : e.name === "SyntaxError"
        ? "数据格式异常，无法读取"
        : e.message;
  diagnostic.value = {
    reason,
    platform: config.value.url?.includes("gitee.com") ? "Gitee" : "GitHub",
    step:
      e.requestStep
        ?.split(" · ")[0]
        ?.replace(/^(上传|读取) .+/, "$1仓库文件") || "绑定检查",
    status: e.status || e.probeStatus,
    ms: e.requestMs,
    retries: e.retries || 0,
  };
  return reason;
}
function bindingTask() {
  diagnostic.value = null;
  const controller = new AbortController();
  activeSync = controller;
  canStop.value = true;
  syncing.value = "正在验证仓库…";
  return {
    signal: controller.signal,
    report(step) {
      if (controller.signal.aborted) return;
      syncing.value = step.includes("重新验证")
        ? step
        : step === "创建分支"
          ? "正在初始化仓库…"
          : step.includes("分支")
            ? "正在检查分支…"
            : step.includes("上传")
              ? "正在初始化仓库…"
              : step === "验证仓库"
                ? "正在验证仓库…"
                : "正在核对仓库…";
    },
  };
}
function endBinding() {
  activeSync = null;
  canStop.value = false;
  syncing.value = "";
}
async function connect(test = false) {
  if (syncing.value) return;
  const task = bindingTask();
  let run = false,
    first = false;
  try {
    let value = draft.value.trim() || token.value;
    if (!value && vault.value && pass.value)
      value = await recover(vault.value, pass.value, bound.value.identity);
    if (!value) throw Error("请输入访问令牌或解锁已保存的令牌");
    if (!bound.value && authMode.value === "password" && pass.value.length < 10)
      throw Error("本地密码至少 10 个字符");
    const address = config.value.url,
      requested = config.value.branch;
    const info = await probe(address, requested, value, !bound.value, task);
    task.signal.throwIfAborted();
    if (address !== config.value.url || requested !== config.value.branch)
      return;
    if (info.choices) {
      branchChoices.value = info.choices;
      message("仓库没有默认分支，请选择同步分支");
      return;
    }
    inspection.value = info;
    testResult.value = test;
    if (test) {
      message("读取成功，未写入仓库");
      return;
    }
    if (!bound.value) {
      if (page.value !== 4 || !settingsOpen.value) return;
      if (info.public) {
        confirmation.value = { info, value };
        return;
      }
      await finishBinding(info, value, task);
      first = true;
    } else {
      if (info.identity !== bound.value.identity)
        throw Error("仓库身份发生变化，请重新绑定");
      if (info.public && !bound.value.public) {
        blocked = true;
        syncStatus.value = "仓库已公开";
        throw Error("仓库已变为公共，已暂停同步。请恢复私有或重新绑定。");
      }
      await storeBinding(info, value);
      run = true;
    }
  } catch (e) {
    message(task.signal.aborted ? "已停止绑定操作" : reportFailure(e));
  } finally {
    endBinding();
  }
  if (first) await completeBinding();
  else if (run) await sync();
}
async function storeBinding(info, value) {
  const mode = authMode.value;
  const board = !info.public && boardEnabled.value;
  vault.value = await lock(() =>
    authorize(
      info,
      value,
      mode,
      pass.value,
      config.value.auto,
      board,
      bound.value?.identity,
    ),
  );
  bound.value = info;
  config.value = {
    url: info.repo,
    branch: info.branch,
    auto: config.value.auto,
  };
  boardEnabled.value = board;
  token.value = value;
  blocked = false;
  conflict.value = "";
  promptUnlock.value = false;
  cancelEdit();
  channel.postMessage("access");
  syncStatus.value = "已授权";
}
async function finishBinding(info, value, task) {
  const checked = await lock(async () => {
    if (await (await db).get("settings", "space"))
      throw Error("本地已绑定，请刷新页面");
    return initializeBinding({ ...info }, value, task);
  }, task.signal);
  task.signal.throwIfAborted();
  canStop.value = false;
  activeSync = null;
  syncing.value = "正在保存绑定…";
  await storeBinding({ ...checked }, value);
}
async function bind() {
  if (syncing.value || !confirmation.value) return;
  const { info, value } = confirmation.value;
  confirmation.value = null;
  const task = bindingTask();
  try {
    await finishBinding(info, value, task);
  } catch (e) {
    message(task.signal.aborted ? "已停止绑定操作" : reportFailure(e));
    return;
  } finally {
    endBinding();
  }
  await completeBinding();
}
async function forget(remove = false) {
  if (syncing.value) return;
  if (
    remove &&
    pending.value &&
    token.value &&
    confirm("还有待上传记录。先同步再解绑？")
  ) {
    await sync();
    if (pending.value) return;
  }
  if (
    remove &&
    !confirm(
      "解除绑定将清除本机令牌与连接设置，保留本地和远端数据。再次绑定会上传全部本地记录。确认解绑？",
    )
  )
    return;
  if (remove)
    try {
      await collect(await allIds(), undefined, undefined, true);
    } catch (e) {
      message("解绑前需要补齐图片：" + e.message);
      return;
    }
  await lock(() => clearAccess(remove));
  retryAt = 0;
  clearTimeout(retryTimer);
  token.value = "";
  stats.value = null;
  blocked = false;
  conflict.value = "";
  await readBinding();
  channel.postMessage("access");
  pending.value = await (await db).count("queue");
  message(
    remove ? "已解除绑定，本地题库已保留" : "已清除本机令牌，仓库仍然绑定",
  );
}
async function changeRemember(e) {
  remember.value = e.target.checked;
  if (!bound.value) return;
  if (!remember.value) {
    await lock(() => clearAccess());
    vault.value = null;
    usePassword.value = false;
    pass.value = "";
    channel.postMessage("access");
    message(
      token.value
        ? "已删除本机密文和密钥，当前页面仍可同步"
        : "已删除本机密文和密钥",
    );
  } else if (token.value && !usePassword.value) {
    try {
      await storeBinding({ ...bound.value }, token.value);
      message("访问令牌已加密保存");
    } catch (e) {
      remember.value = false;
      message(e.message);
    }
  } else editing.value = true;
}
async function changeAuto(e) {
  config.value.auto = e.target.checked;
  if (!bound.value) return;
  await (await db).put("settings", { ...config.value }, "config");
  if (config.value.auto) {
    paused.value = false;
    sync(false);
  }
}
async function setBoard(e) {
  boardEnabled.value = e.target.checked;
  if (!boardEnabled.value) background?.abort();
  if (!bound.value) return;
  const d = await db;
  await d.put("settings", boardEnabled.value, "board-enabled");
}
let retryAt = 0;
async function sync(manual = true, force = false) {
  if (!manual && (paused.value || Date.now() < retryAt)) return;
  if (
    !bound.value ||
    !token.value ||
    (!manual && (sheet.value === "transfer" || !config.value.auto || blocked))
  )
    return;
  if (syncing.value) {
    if (!manual) followup = true;
    return;
  }
  if (!navigator.onLine) {
    syncStatus.value = "离线 · 已保存";
    return;
  }
  if (
    force &&
    bound.value.public &&
    !confirm("本次将整份覆盖仓库 README.md，确认继续？")
  )
    return;
  if (syncing.value) return;
  paused.value = false;
  clearTimeout(uploadTimer);
  firstPending = 0;
  background?.abort();
  const controller = new AbortController();
  activeSync = controller;
  canStop.value = true;
  syncing.value = "连接中";
  lastAttempt = Date.now();
  retryAt = 0;
  clearTimeout(retryTimer);
  try {
    const b = bound.value;
    const opts = {
      url: b.repo,
      branch: b.branch,
      expected: b.identity,
      token: token.value,
      board: boardEnabled.value,
      manual,
      force,
      allowPublic: b.public,
      publicBoard: b.public && force,
    };
    let notify;
    const saved = new Promise((resolve) => {
      notify = resolve;
    });
    const done = lock(async () => {
      const d = await db;
      if ((await d.get("settings", "space")) !== b.identity)
        throw Error("绑定已变更，请重新打开网页");

      const recent = await d.get("settings", "last-success");
      if (
        !manual &&
        recent >= lastAttempt &&
        Date.now() - recent < 10000 &&
        !(await d.count("queue"))
      )
        return null;
      return job(
        "sync",
        { config: opts },
        (step) => {
          if (activeSync === controller && !controller.signal.aborted)
            syncing.value = step;
        },
        controller.signal,
        (result) => {
          background = controller;
          boardBusy.value = true;
          activeSync = null;
          canStop.value = false;
          notify(result);
        },
      );
    }, controller.signal);
    const result = await Promise.race([saved, done]);
    if (!result) {
      lastSync.value = await (await db).get("settings", "last-success");
      pending.value = await (await db).count("queue");
      return true;
    }
    stats.value = result;
    if (background === controller)
      done
        .then(
          (final) => {
            if (
              background === controller &&
              bound.value?.identity === b.identity
            ) {
              stats.value = final;
              boardTime.value = final.boardTime;
            }
          },
          () => {
            if (background === controller)
              stats.value = { ...result, boardStatus: "仓库首页更新待重试" };
          },
        )
        .finally(() => {
          if (background === controller) {
            background = null;
            boardBusy.value = false;
          }
        });
    diagnostic.value = null;
    lastSync.value = Date.now();
    await (await db).put("settings", lastSync.value, "last-success");
    channel.postMessage({ synced: lastSync.value, space: b.identity });
    boardTime.value = stats.value.boardTime;
    scheduleTrim();
    syncStatus.value = "已同步";
    blocked = false;
    retries = 0;
    conflict.value = "";
    pending.value = await (await db).count("queue");
    if (stats.value.pulled) {
      if (playing.value) pendingRefresh.value = true;
      else await reload(undefined, page.value !== 2);
      channel.postMessage("changed");
    }
    return true;
  } catch (e) {
    if (controller.signal.aborted) {
      paused.value = true;
      conflict.value = "";
      syncStatus.value = "已停止";
      message("已停止同步，进度保存在本地。点击云朵继续");
      return false;
    }
    conflict.value = reportFailure(e);
    blocked =
      [401, 403, 404].includes(e.status || e.probeStatus) ||
      /公开|身份|已变更|已删除|分支不存在|回退|校验失败|索引已消失/.test(
        e.message,
      );
    syncStatus.value = e.authRejected
      ? "授权验证失败"
      : blocked
        ? "同步暂停"
        : "同步失败";
    if (e.authRejected) {
      editing.value = true;
    }
    if (!blocked && config.value.auto) {
      const delay = Math.max(
        e.retryAfter || 0,
        Math.min(1800000, 30000 * 2 ** Math.min(6, retries++)),
      );
      retryAt = Date.now() + delay;
      retryTimer = setTimeout(() => {
        retryAt = 0;
        sync(false);
      }, delay);
    }
    if (manual || blocked) message(conflict.value);
  } finally {
    activeSync = null;
    canStop.value = false;
    syncing.value = "";
    if (followup) {
      followup = false;
      if (!conflict.value && pending.value) sync(false);
    }
  }
}

async function migrate() {
  await forget(true);
  if (!bound.value) openCloud();
}
async function unlockSaved() {
  promptUnlock.value = false;
  await connect();
  if (!token.value) openCloud();
}
let uploadTimer,
  firstPending = 0;
function scheduleUpload() {
  clearTimeout(uploadTimer);
  firstPending ||= Date.now();
  uploadTimer = setTimeout(
    () => sync(false),
    Math.min(8000, firstPending + 60000 - Date.now()),
  );
}
let refreshTimer;
channel.onmessage = async ({ data }) => {
  if (data?.synced) {
    if (bound.value?.identity === data.space) {
      lastSync.value = data.synced;
      pending.value = await (await db).count("queue");
    }
    return;
  }
  if (data === "access") {
    token.value = "";
    await readBinding();
    return;
  }
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    if (playing.value) pendingRefresh.value = true;
    else reload(undefined, page.value === 0);
  }, 350);
};
onMounted(async () => {
  const d = await db;
  await readBinding();
  scheduleTrim();
  await reload(undefined, true);
  loaded.value = true;
  sync(false);
  window.addEventListener("focus", () => {
    if (Date.now() - lastAttempt > 30000) sync(false);
  });
  window.addEventListener("offline", () => {
    if (bound.value) syncStatus.value = "离线 · 已保存";
  });
  setInterval(() => {
    if (
      !exam.value &&
      Math.floor(Date.now() / 60000) === Math.floor(now.value / 60000)
    )
      return;
    now.value = Date.now();
    if (exam.value && !left.value && !saving.value && !ending.value) endExam();
  }, 1000);
  setInterval(() => sync(false), 120000);
  window.addEventListener("online", () => sync(false));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden ? pending.value : Date.now() - lastAttempt > 30000)
      sync(false);
  });
});
function remove(s) {
  if (s.deleted || confirm("移入回收站？可以在题库页恢复。"))
    action("remove", { value: !s.deleted }, s);
}
function restoreVersion(s, id) {
  const v = s.versions.find((x) => x.id === id);
  if (v && confirm("恢复这个题库版本？历史作答会保留。"))
    record(
      event(s.b, "bank", {
        meta: v.meta,
        mediaParts: v.mediaParts || [],
        trashParts: v.trashParts || [],
        aliases: v.aliases || [],
        ...(v.source ? { source: v.source } : {}),
        parts: v.parts,
        count: v.count,
        parent: s.bank.id,
      }),
    );
}
const sample = computed(() => preview.value?.qs[idx.value]);
const chapterStats = computed(() => {
  tick.value;
  const map = new Map(
    (bank.value?.bank.meta[10] || []).map((g) => [
      g,
      { total: 0, done: 0, right: 0, count: 0 },
    ]),
  );
  for (const x of questions.value) {
    const v = state(x),
      c = map.get(x.c) || { total: 0, done: 0, right: 0, count: 0 };
    c.total++;
    c.done += Number(v.round === bank.value.round);
    c.count += v.objective || 0;
    c.right += v.right || 0;
    map.set(x.c, c);
  }
  return [...map].filter(([, v]) => v.total);
});
const defaults = { auto: true, delay: 750, align: true, motion: true };
const practice = ref({
  ...defaults,
  ...JSON.parse(localStorage.getItem("praxis-practice") || "{}"),
});
watch(
  practice,
  (v) => localStorage.setItem("praxis-practice", JSON.stringify(v)),
  { deep: true },
);
const delayOptions = [300, 500, 750, 1000, 1500, 2000].map((value) => ({
  value,
  label: value / 1000 + " 秒",
}));
const mergeNew = ref(true),
  duplicateInfo = shallowRef({}),
  questionCard = ref(),
  missChapter = ref(""),
  missKind = ref(""),
  missPage = ref(0);
const missing = computed(() =>
  questions.value.filter((x) => state(x).round !== bank.value.round),
);
const unvisited = computed(() =>
  missing.value.filter(
    (x) =>
      (!missChapter.value || missChapter.value === x.c) &&
      (missKind.value === "" || missKind.value === x.k),
  ),
);
watch(
  [missChapter, missKind, current, () => missing.value.length],
  () => (missPage.value = 0),
);
const firstRate = computed(() => {
  const rows = questions.value
    .map(state)
    .filter((v) => v.round === bank.value.round && v.firstRight != null);
  return rows.length
    ? coverage(rows.filter((v) => v.firstRight).length, rows.length) + "%"
    : "—";
});
async function inspectDuplicates(s) {
  const info = await job("duplicates", {
    config: { parts: [...s.bank.parts] },
  });
  duplicateInfo.value = { ...duplicateInfo.value, [s.bank.id]: info };
}
async function toggleMerge(s, info) {
  const after = s.merge ? s.bank.count : s.bank.count - info.aliases.length;
  if (
    !confirm(
      "切换后练习范围为 " +
        after +
        " 题，保留原题与历史。未完成的练习将按有效题目重建。继续？",
    )
  )
    return;
  await action(
    "merge",
    { value: !s.merge, aliases: info.aliases, version: s.bank.id },
    s,
  );
}
const dailyRemaining = computed(() =>
  Math.min(
    missing.value.length,
    Math.max(
      0,
      daily.value -
        (bank.value?.plan.date
          ? 0
          : questions.value.filter(
              (x) =>
                state(x).round === bank.value.round &&
                state(x).firstDay === day.value,
            ).length),
    ),
  ),
);
const feedback = computed(() =>
  q.value?.k === 1 && result.value !== null && !exam.value
    ? marking(q.value.a, pick.value)
    : null,
);
function verdict(i) {
  if (result.value === null || exam.value) return "";
  const c = ABC[i],
    right = q.value.a.includes(c),
    chosen = pick.value.includes(c);
  return right
    ? chosen
      ? "正确"
      : q.value.k === 1
        ? "漏选"
        : "正确答案"
    : chosen
      ? "错选"
      : "";
}
let autoTimer, feedbackFrame;
function stopAuto() {
  cancelAnimationFrame(feedbackFrame);
  clearTimeout(autoTimer);
}
const frame = computed(() =>
  playing.value && session.value
    ? [session.value.id, session.value.i, session.value.grading].join(":")
    : "",
);
function scheduleNext() {
  stopAuto();
  const key = frame.value;
  if (
    !key ||
    !practice.value.auto ||
    !result.value ||
    session.value.mode === "单题练习" ||
    document.hidden ||
    menuOpen.value ||
    details.value
  )
    return;
  // Let the committed verdict paint before counting the user's reading time.
  feedbackFrame = requestAnimationFrame(() => {
    feedbackFrame = requestAnimationFrame(() => {
      autoTimer = setTimeout(() => {
        if (
          frame.value === key &&
          result.value === true &&
          !saving.value &&
          !document.hidden &&
          !document.querySelector("dialog[open], .personal textarea")
        )
          next();
      }, practice.value.delay);
    });
  });
}
watch(
  [frame, menuOpen, details, () => practice.value.auto, () => document.hidden],
  stopAuto,
  { flush: "sync" },
);
document.addEventListener("visibilitychange", stopAuto);
let preload;
watch(frame, async (key) => {
  clearTimeout(preload);
  protectedMedia.clear();
  if (key && q.value) for (const h of ids([q.value])) protectedMedia.add(h);
  if (key)
    preload = setTimeout(async () => {
      const s = session.value;
      if (!s || !playing.value) return;
      const upcoming = s.ids
        .slice(s.i + 1, s.i + 4)
        .map((id) => lookup.value.get(id))
        .filter(Boolean);
      for (const x of upcoming)
        for (const h of refs([x.t, ...x.o].join(""))) {
          if (frame.value !== key) return;
          await getImage(h).catch(() => {});
        }
    }, 650);

  if (!key) return;
  await nextTick();
  requestAnimationFrame(() => {
    const el = questionCard.value;
    if (!el || key !== frame.value) return;
    if (practice.value.align) {
      const h = document.querySelector("header");
      const top =
        getComputedStyle(h).position === "sticky" ? h.offsetHeight : 0;
      window.scrollTo({
        top: Math.max(0, scrollY + el.getBoundingClientRect().top - top - 10),
        behavior: "instant",
      });
    }
    if (
      practice.value.motion &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      el.animate(
        [
          { opacity: 0.68, transform: "translateY(6px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 160 },
      );
  });
});
</script>
<template>
  <div class="shell" :class="{ dark }">
    <header>
      <div class="bar">
        <b class="brand" @click="go(0)"
          ><i><BookOpen /></i>Praxis</b
        >
        <nav>
          <button
            v-for="item in nav"
            :key="item.id"
            :class="{ selected: item.id === page }"
            :aria-current="item.id === page ? 'page' : undefined"
            @click="item.id === 5 ? openBook(false) : go(item.id)"
          >
            <component :is="item.icon" />{{ item.label }}
          </button>
        </nav>
        <div class="row">
          <SyncButton
            :data-board-busy="boardBusy || undefined"
            :state="cloudState"
            :label="syncLabel"
            :summary="cloudSummary"
            :animate="prefs.themeAnimation"
            @activate="tapCloud"
            @inspect="inspectCloud"
          /><button
            class="theme-cycle"
            aria-label="切换主题"
            :title="themes.find((t) => t.id === displayedMode).label"
            @click="cycleTheme"
          >
            <component :is="themes.find((t) => t.id === displayedMode).icon" />
          </button>
          <span class="theme-status" role="status">{{ hint }}</span>
        </div>
      </div>
    </header>
    <UpdatePrompt
      v-if="waiting"
      :latest="onlineRelease"
      @later="later"
      @upgrade="upgrade"
    />
    <Zoom
      v-if="zoom"
      :list="zoom.list"
      :initial="zoom.initial"
      @close="closeZoom"
    />
    <main
      :class="{ fx: prefs.themeAnimation, profilePage: page === 4 }"
      @dragover.prevent
      @drop.prevent="!editor && openFile($event.dataTransfer.files[0])"
    >
      <dialog
        v-if="sheet"
        ref="sheetDialog"
        class="bind-dialog tool-sheet"
        :class="{ 'card-drawer': ['card', 'report'].includes(sheet) }"
        :aria-label="
          ['card', 'report'].includes(sheet)
            ? '答题卡'
            : sheet === 'library'
              ? '公共题库'
              : sheet === 'wrong'
                ? '导出' + bookTitle
                : sheet === 'notes'
                  ? '题目备注'
                  : '仓库转移'
        "
        @cancel.prevent="dismissSheet()"
        @click="outsideSheet"
      >
        <div
          class="sheet-grip"
          @pointerdown="gripStart"
          @pointerup="gripEnd"
        ></div>
        <AnswerCard
          v-if="sheet === 'report' && examReport"
          :rows="examReport"
          :current="reportIndex"
          mode="考试结果"
          :report="true"
          @close="dismissSheet()"
          @jump="(i) => (reportIndex = i)"
          ><QuestionNote
            :key="examReport[reportIndex].id"
            :value="note(examReport[reportIndex].id)"
            :save="writer(examReport[reportIndex].id)"
        /></AnswerCard>
        <AnswerCard
          v-else-if="sheet === 'card' && session"
          :rows="cards"
          :current="session.i"
          :mode="session.mode"
          :exam="exam"
          :grading="session.grading"
          @close="dismissSheet()"
          @jump="(i) => dismissSheet(() => jump(i))"
          @submit="dismissSheet(requestFinish)"
        />
        <BankLibrary
          v-else-if="sheet === 'library'"
          :active="active"
          :online="online"
          @close="dismissSheet()"
          @import="(file, source) => dismissSheet(() => openFile(file, source))"
        />
        <div v-else-if="sheet === 'notes'">
          <div class="spread">
            <h2>题目备注</h2>
            <button @click="dismissSheet()">关闭</button>
          </div>
          <QuestionPreview :q="previewQuestion" />
          <QuestionNote
            :value="note(previewQuestion.id)"
            :save="writer(previewQuestion.id)"
          />
        </div>
        <div v-else-if="sheet === 'wrong'" class="wrong-export">
          <div class="spread">
            <h2>导出{{ bookTitle }}</h2>
            <button @click="dismissSheet()">取消</button>
          </div>
          <p>{{ name(bank) }} · {{ bookTitle }}共 {{ wrongRows.length }} 道</p>
          <div class="row">
            <button
              v-for="fmt in ['xlsx', 'praxis']"
              :class="{ selected: exportOptions.format === fmt }"
              @click="exportOptions.format = fmt"
            >
              {{ fmt === "xlsx" ? "Excel" : "Praxis 题库" }}
            </button>
          </div>
          <ToggleSwitch
            v-if="subset.length && subset.length !== wrongRows.length"
            v-model="exportOptions.filtered"
            >仅导出筛选结果（{{ subset.length }} 题）</ToggleSwitch
          >
          <template v-if="exportOptions.format === 'xlsx'">
            <ToggleSwitch v-model="exportOptions.answers"
              >包含正确答案</ToggleSwitch
            >
            <ToggleSwitch v-model="exportOptions.images"
              >包含题目图片</ToggleSwitch
            >
          </template>
          <ToggleSwitch v-model="exportOptions.solutions"
            >包含解析</ToggleSwitch
          >
          <ToggleSwitch v-model="exportOptions.notes"
            >包含个人备注</ToggleSwitch
          >
          <small v-if="exportOptions.format === 'praxis'"
            >保留答案和图片，可作为独立题库导入。</small
          >
          <small v-else-if="!exportOptions.answers || !exportOptions.images"
            >省略答案或图片的文件适合打印，重新导入时可能缺少题目内容。</small
          >
          <button class="solid" @click="exportWrong">
            导出
            {{ exportOptions.filtered ? subset.length : wrongRows.length }} 道题
          </button>
        </div>
        <TransferDialog
          v-else
          :bound="bound"
          :token="token"
          :auto="config.auto"
          :board-enabled="boardEnabled"
          :pending="pending"
          :count="catalog.length"
          :save="transferBinding"
          @close="dismissSheet()"
          @space="switchSpace()"
          @sync="dismissSheet(() => sync())"
          @unlock="dismissSheet(tapCloud)"
        />
      </dialog>
      <BindDialog
        v-if="confirmation"
        :pending="pending"
        :info="confirmation.info"
        :count="catalog.length"
        @accept="bind"
        @cancel="confirmation = null"
      />
      <dialog
        class="bind-dialog"
        v-if="promptUnlock"
        @vue:mounted="(v) => v.el.showModal()"
        @cancel.prevent="promptUnlock = false"
      >
        <h3>解锁云端同步</h3>
        <p>{{ bound?.repo }}</p>
        <input
          type="password"
          placeholder="输入本地密码"
          autocomplete="off"
          v-model="pass"
          @keyup.enter="unlockSaved"
        />
        <div class="row">
          <button
            @click="
              promptUnlock = false;
              pass = '';
            "
          >
            暂用本地</button
          ><button class="solid" @click="unlockSaved">解锁并同步</button>
        </div>
      </dialog>
      <section class="unbound" v-if="page === 0 && loaded && !bound">
        <div class="spread">
          <small>仅本地保存</small
          ><button @click="openCloud()">绑定个人仓库 <ChevronRight /></button>
        </div>
      </section>
      <template v-if="editor"
        ><button class="back-link" @click="routes.back">
          <ChevronLeft />返回
        </button>
        <BankEditor
          ref="editorRef"
          :initial="editor"
          :apply="applyEditor"
          @close="routes.back()"
      /></template>
      <template v-else>
        <button
          v-if="!playing && (page || preview || details)"
          class="back-link"
          @click="routes.back"
        >
          <ChevronLeft />返回
        </button>
        <div v-if="notice" role="status" class="toast">{{ notice }}</div>
        <div v-if="busy" class="toast">
          {{ busy }}…<button
            v-if="busy === '正在校验题库' || busy.startsWith('读取图片')"
            style="color: white"
            @click="cancelJob?.()"
          >
            取消
          </button>
        </div>
        <div v-if="!playing" class="spread">
          <div>
            <small v-if="page !== 4"
              >{{
                [
                  "今日学习",
                  "题库管理",
                  "练习中心",
                  "学习报告",
                  "个人空间",
                  "专项复习",
                ][page]
              }}　/　{{ new Date().toLocaleDateString("zh-CN") }}</small
            >
            <h1>
              {{
                page === 0
                  ? bank
                    ? "继续学习"
                    : "开始你的第一次练习"
                  : ["", "我的题库", "刷题", "学习统计", "我的", "复习中心"][
                      page
                    ]
              }}
            </h1>
          </div>
          <SelectMenu
            v-if="!playing && active.length && page !== 1 && page !== 4"
            class="subject"
            title="切换题库"
            bank
            :items="bankOptions"
            :model-value="current"
            @update:model-value="chooseBank(active.find((s) => s.b === $event))"
          />
        </div>
        <template
          v-if="
            loaded &&
            ((!bank && page !== 4 && page !== 1) || (page === 1 && !preview))
          "
        >
          <section class="hero intro">
            <div>
              <span class="tag">EXCEL　/　WPS</span>
              <h2>
                {{ active.length ? "添加新题库" : "把你的题库，变成每日练习" }}
              </h2>
              <p>从公共题库中选择，或拖入自己的 Excel、.praxis 文件。</p>
              <div class="row">
                <button class="outline" @click="manageBank()">
                  <Plus />新建题库
                </button>
                <button class="primary" @click="showSheet('library')">
                  <Library />导入已有题库
                </button>
                <a class="outline" href="./Praxis_题库导入模板.xlsx" download
                  ><FileSpreadsheet />下载 Excel 模板</a
                ><label class="outline"
                  ><Plus />本地导入<input
                    type="file"
                    accept=".xlsx,.praxis"
                    @change="readFile($event, openFile)"
                /></label>
              </div>
            </div>
            <div class="art">
              <div class="paper">
                <b>01　/　单选题</b>
                <hr />
                <hr />
                <span>A　</span><span class="right">B　✓</span><span>C　</span>
              </div>
            </div>
          </section>
          <div v-if="!catalog.length" class="steps">
            <section
              v-for="(text, i) in [
                '在「题库信息」填写名称，每个文件对应一个题库。',
                '在「题目数据」每行填写一道题，支持五种题型。',
                '上传并预览，确认保存后就可以离线练习。',
              ]"
            >
              <small>0{{ i + 1 }}</small>
              <h3>{{ ["下载模板", "填写题目", "开始刷题"][i] }}</h3>
              <p>{{ text }}</p>
            </section>
          </div>
        </template>
        <template v-if="page === 1 && preview">
          <section>
            <div class="spread">
              <h2>{{ preview.meta[0] }}</h2>
              <button @click="manageBank(null, true)">导入前编辑</button>
              <button @click="cancelImport"><X />取消</button>
            </div>
            <p>
              共 {{ preview.qs.length }} 题 · {{ preview.errors.length }} 处错误
              · {{ preview.warnings.length }} 条提醒 ·
              {{ preview.mediaCount }} 张图片 · 文件
              {{ (preview.fileSize / 1048576).toFixed(2) }} MB
            </p>
            <div class="scroll">
              <p
                v-for="[line, error] in [
                  ...preview.errors,
                  ...preview.warnings,
                ].slice(0, 200)"
                class="bad"
              >
                第 {{ line }} 行　{{ error }}
              </p>
            </div>
            <details
              v-if="
                preview.duplicates.groups.length ||
                preview.duplicates.suspects.length
              "
              class="manage"
            >
              <summary>
                重复题详情 · 可合并 {{ preview.duplicates.aliases.length }} 条
              </summary>
              <p v-for="g in preview.duplicates.groups">
                原题号 {{ g.join("、") }}
              </p>
              <p v-for="g in preview.duplicates.suspects">
                疑似重复，保留 {{ g.join("、") }}
              </p>
            </details>
            <label
              v-if="preview.duplicates.aliases.length && strategy === '新建'"
              class="pref"
              ><input type="checkbox" v-model="mergeNew" />合并完全重复题目 ·
              练习
              {{
                preview.qs.length -
                (mergeNew ? preview.duplicates.aliases.length : 0)
              }}
              题，保留全部原题</label
            >
            <div v-if="!preview.errors.length" class="row">
              <SelectMenu
                title="导入方式"
                v-model="strategy"
                :items="strategies"
              />
              <SelectMenu
                v-if="strategy !== '新建'"
                title="目标题库"
                bank
                v-model="target"
                :items="bankOptions"
              />
              <button class="solid" @click="commit">确认导入</button>
            </div>
          </section>
          <section>
            <QuestionPreview :q="sample" />
            <div class="row">
              <button :disabled="idx === 0" @click="idx--">上一题</button
              >{{ idx + 1 }} / {{ preview.qs.length
              }}<button :disabled="idx >= preview.qs.length - 1" @click="idx++">
                下一题
              </button>
            </div>
          </section>
        </template>
        <template v-if="page === 1 && !preview">
          <section v-for="s in catalog" :key="s.b">
            <div class="spread">
              <h3>
                {{ name(s) }}
                {{ s.deleted ? "· 回收站" : s.archived ? "· 已归档" : "" }}
              </h3>
              <small>{{ s.bank.count }} 题</small>
            </div>
            <p>{{ s.bank.meta[3] }}</p>
            <small v-if="s.bank.media?.length"
              >{{ s.bank.media.length }} 张图片 ·
              可在「我的」下载离线资源</small
            >

            <details
              class="manage"
              @toggle="
                $event.target.open &&
                !duplicateInfo[s.bank.id] &&
                safe('正在检查重复题', () => inspectDuplicates(s))
              "
            >
              <summary>重复题检查{{ s.merge ? " · 已开启合并" : "" }}</summary>
              <template v-for="info in [duplicateInfo[s.bank.id]]"
                ><div v-if="info">
                  <p>
                    原始 {{ s.bank.count }} 题 · 独立
                    {{ s.bank.count - info.aliases.length }} 题
                  </p>
                  <button
                    v-if="info.aliases.length || s.merge"
                    class="outline"
                    @click="toggleMerge(s, info)"
                  >
                    {{ s.merge ? "恢复原题练习" : "合并完全重复题目" }}
                  </button>
                  <p v-for="g in info.groups">原题号 {{ g.join("、") }}</p>
                  <p v-for="g in info.suspects">
                    疑似重复，保留 {{ g.join("、") }}
                  </p>
                </div></template
              >
            </details>
            <p
              class="bad"
              v-if="
                new Set(s.versions.map((v) => v.parent)).size <
                s.versions.length
              "
            >
              检测到并行修改，已保留历史版本。请核对后选择需要的版本。
            </p>
            <div class="row">
              <button
                class="solid"
                v-if="!s.archived && !s.deleted"
                @click="
                  chooseBank(s);
                  go(0);
                "
              >
                进入题库
              </button>
              <button
                v-if="!s.deleted && !s.archived"
                class="outline"
                @click="manageBank(s)"
              >
                管理题目
              </button>
              <details class="bank-more">
                <summary>更多</summary>
                <div class="row">
                  <button @click="exportBook(s)">导出 Excel</button
                  ><button @click="exportBook(s, 'praxis')">导出 .praxis</button
                  ><button
                    v-if="!s.deleted"
                    @click="action('archive', { value: !s.archived }, s)"
                  >
                    {{ s.archived ? "取消归档" : "归档" }}</button
                  ><button @click="remove(s)">
                    {{ s.deleted ? "恢复题库" : "移入回收站" }}
                  </button>
                </div>
              </details>
              <SelectMenu
                v-if="s.versions.length > 1"
                title="历史版本"
                :items="
                  s.versions.map((v) => ({
                    value: v.id,
                    label: new Date(v.time).toLocaleString(),
                    count: v.count,
                  }))
                "
                @update:model-value="restoreVersion(s, $event)"
              />
            </div></section
        ></template>
        <template v-if="bank && page === 5">
          <div class="book-tabs" role="group" aria-label="选择复习题集">
            <button
              v-for="(title, i) in ['错题集', '模糊题集']"
              :key="title"
              :class="i ? 'fuzzy' : 'forgotten'"
              :aria-pressed="fuzzyBook === !!i"
              @click="fuzzyBook = !!i"
            >
              <span
                ><component :is="i ? CircleQuestionMark : CircleX" />{{
                  title
                }}</span
              >
              <Check v-if="fuzzyBook === !!i" class="book-check" />
              <strong
                >{{ i ? memory.counts.fuzzy : metrics.wrong
                }}<small> 道</small></strong
              >
              <small>{{ i ? "需要进一步巩固" : "需要重新掌握" }}</small>
            </button>
          </div>
          <WrongBook
            :key="current + bookTitle"
            :fuzzy="fuzzyBook"
            :rows="wrongRows"
            :filters="wrongFilters"
            :group-name="groupName"
            :note="note"
            :save="writer"
            @train="start(fuzzyBook ? '模糊' : '错题训练', null, $event)"
            @remove="removeWrong"
            @export="prepareWrong"
        /></template>
        <template v-if="loaded && bank && page === 0">
          <section class="hero">
            <div>
              <span class="tag"
                >本轮进度　{{ done }} / {{ total }} · 剩余
                {{ total - done }} 题</span
              >
              <h2>{{ name(bank) }}</h2>
              <template v-if="session && q">
                <div class="study-mode">
                  {{ session.mode }} ·
                  {{ session.scope || q.c || "全部" + groupName }}
                </div>
                <p>
                  第 {{ session.i + 1 }} / {{ session.ids.length }} 题 ·
                  {{
                    session.mode === "背题模式"
                      ? "原题号 " + q.n
                      : "已答 " + session.count + " 题"
                  }}<span v-if="session.count > session.subjective">
                    · 正确率
                    {{
                      Math.round(
                        (100 * session.hits) /
                          (session.count - session.subjective),
                      )
                    }}%</span
                  >
                </p>
              </template>
              <p v-else>
                {{
                  missing.length
                    ? "顺序练习 · " +
                      (done
                        ? "下一题 " + missing[0].n
                        : "全部" + groupName + " · 全部题型")
                    : "本轮已完成"
                }}
              </p>
              <div class="row study-actions">
                <button
                  class="primary"
                  :disabled="opening || saving"
                  @click="homeStart"
                >
                  {{ homeLabel }}<ArrowRight />
                </button>
                <button class="outline" @click="go(2)">切换模式</button>
              </div>
            </div>
            <div class="ring" :style="{ '--pct': percent + '%' }">
              <strong>{{ percent }}%</strong>
            </div>
          </section>
          <div class="steps">
            <section
              v-for="[title, n, i] in [
                ['每日新题', dailyRemaining, 2],
                ['待复习', metrics.due, 5],
                ['错题', metrics.wrong, 3],
              ]"
              role="button"
              tabindex="0"
              @keydown.enter="$event.currentTarget.click()"
              @keydown.space.prevent="$event.currentTarget.click()"
              @click="
                i === 3
                  ? openBook(false)
                  : start(i === 2 ? '每日新题' : modes[i])
              "
            >
              <small>{{ title }}</small>
              <h2>{{ n }} <small>题</small></h2>
            </section>
          </div>
        </template>
        <template v-if="bank && (page === 0 || (page === 2 && !playing))">
          <section v-if="page === 0">
            <div class="spread">
              <h3>今日学习</h3>
              <button @click="go(3)">查看学习统计<ChevronRight /></button>
            </div>
            <p>
              今日已答 {{ metrics.today }} 道 · 客观题正确率
              {{ metrics.accuracy }}
            </p>
            <button class="solid" @click="start('今日任务')">
              开始今日任务
            </button>
            <p>
              新题 {{ memory.today.fresh }}　复习
              {{ memory.today.review }}　巩固
              {{ memory.today.repeat }}　连续学习 {{ memory.streak }} 天
            </p>
            <div class="row">
              <button
                v-for="(title, key) in ratings"
                :class="key"
                @click="key === 'fuzzy' ? openBook(true) : start(title)"
              >
                {{ title }}　{{ memory.counts[key] }}</button
              ><button v-if="memory.stubborn" @click="start('顽固题')">
                顽固题 {{ memory.stubborn }}
              </button>
            </div>
          </section>
          <section v-if="tasks.length">
            <details class="manage paused-tasks">
              <summary>其他未完成练习 · {{ tasks.length }}</summary>
              <button v-for="t in tasks" @click="resume(t)">
                {{ t.mode }} {{ t.scope }} · 已答 {{ t.count }} /
                {{ t.total }}　继续
              </button>
            </details>
          </section>
          <section v-if="page === 2">
            <button v-if="session" class="solid" @click="continueSession">
              继续上次练习
            </button>
            <h3>练习范围</h3>
            <div class="row">
              <SelectMenu
                :title="groupName"
                v-model="chapter"
                :items="ranges.chapters"
              />
              <SelectMenu
                title="题型"
                question-types
                v-model="kind"
                :items="ranges.types"
              /><input v-model="query" placeholder="搜索题号、内容" />
            </div>
            <p>
              匹配 {{ filtered.length }} 道题
              <button
                v-if="chapter || kind !== '' || query"
                @click="chapter = kind = query = ''"
              >
                清除筛选
              </button>
            </p>
            <div class="row">
              随机 / 考试题量
              <input type="number" min="1" v-model="limit" /> 考试分钟
              <input type="number" min="1" v-model="minutes" />
            </div>
          </section>
          <section>
            <div class="spread">
              <h3>快捷练习</h3>
              <button v-if="!page" @click="go(2)">
                自定义范围<ChevronRight />
              </button>
            </div>
            <div class="modes">
              <button v-for="(mode, i) in modes" @click="start(mode)">
                <component :is="symbols[i]" />{{ mode }}
              </button>
            </div>
          </section>
          <section v-if="page === 2">
            <h3>浏览题目</h3>
            <div
              class="browse-item"
              v-for="x in filtered.slice(offset, offset + 30)"
            >
              <button class="list" @click="start('单题练习', x)">
                <QuestionType :kind="x.k" /> {{ x.n }}　<Rich
                  :text="x.t"
                  small
                /></button
              ><button
                aria-label="题目备注"
                :class="{ selected: !!note(x.id) }"
                @click="
                  previewQuestion = x;
                  showSheet('notes');
                "
              >
                <NotebookPen :size="18" /></button
              ><button v-if="state(x).count" @click="showHistory(x)">
                记录
              </button>
            </div>
            <button :disabled="!offset" @click="offset -= 30">上一页</button
            ><button
              :disabled="offset + 30 >= filtered.length"
              @click="offset += 30"
            >
              下一页
            </button>
          </section>
          <section v-else>
            <div class="spread">
              <h3>学习计划</h3>
              <button @click="reset('round')">开始新一轮</button>
            </div>
            <div class="row">
              每日新题<input
                type="number"
                min="1"
                v-model="plan.daily"
              />复习上限<input
                type="number"
                min="0"
                v-model="plan.review"
              />考试日期<input type="date" v-model="plan.date" /><button
                class="solid"
                @click="
                  action('plan', { plan: { ...plan } });
                  message('学习计划已保存');
                "
              >
                保存计划
              </button>
            </div>
            <p>设置考试日期后，会根据剩余天数自动分配新题。</p>
          </section>
        </template>
        <template v-if="page === 2 && playing && q">
          <section
            ref="questionCard"
            class="question-card"
            :class="{ animated: practice.motion }"
          >
            <div class="spread question-top">
              <button aria-label="返回" @click="routes.back">
                <ChevronLeft />
              </button>
              <small
                >{{ session.mode }}　{{ session.i + 1 }} /
                {{ session.ids.length }}　{{ exam ? left + " 秒" : "" }}</small
              ><button :disabled="saving || ending" @click="showSheet('card')">
                答题卡
              </button>
              <button
                v-if="exam"
                @click="flag"
                :aria-pressed="!!session.flags?.[q.id]"
              >
                {{ session.flags?.[q.id] ? "已标记" : "待检查" }}
              </button>
              <button
                v-else
                @click="
                  action('star', {
                    q: q.id,
                    group: !!bank.merge,
                    value: !state(q).star,
                  })
                "
              >
                <Star :fill="state(q).star ? 'currentColor' : 'none'" />收藏
              </button>
            </div>
            <progress
              :value="session.i + 1"
              :max="session.ids.length"
            ></progress>
            <div class="row question-info">
              <QuestionType :kind="q.k" /><small>{{ q.c }} · {{ q.n }}</small
              ><span class="tag" v-if="session.ids.indexOf(q.id) !== session.i"
                >巩固复习</span
              >
            </div>
            <small
              v-if="session.baseTotal && session.ids.length > session.baseTotal"
              >独立题 {{ session.baseTotal }} · 额外巩固
              {{ session.ids.length - session.baseTotal }} 次</small
            >
            <div v-if="exam && q.k === 4">
              <h2 class="stem"><Rich :text="q.t" /></h2>
              <p>请先回忆答案，交卷后逐题查看参考答案并自评。</p>
              <div class="spread">
                <button :disabled="saving || ending" @click="requestFinish">
                  提前交卷</button
                ><button class="solid" @click="examRecall">
                  {{
                    session.i + 1 === session.ids.length &&
                    !taskNow().papers?.size &&
                    !session.jumped
                      ? "交卷并自评"
                      : "已回忆，下一题"
                  }}
                </button>
              </div>
            </div>
            <div v-else-if="q.k === 4 && result !== null">
              <h2 class="stem"><Rich :text="q.t" /></h2>
              <aside>
                自评　{{ pick }}
                <p>参考答案　<Rich :text="answer" /><Rich :text="q.ax" /></p>
                <p><Rich :text="q.x" /></p>
              </aside>
              <button class="solid" @click="next">下一题</button>
            </div>
            <Recall
              v-else-if="q.k === 4"
              :key="session.id + '-' + session.i"
              :q="q"
              :state="state(q)"
              :revealed="revealed"
              @reveal="revealAnswer"
              :mode="session.grading ? '考后自评' : session.mode"
              :saving="saving"
              :remaining="session.ids.length - session.i - 1"
              @next="next"
              @rate="submit"
              @finish="requestFinish"
            />
            <template v-else>
              <h2 class="stem"><Rich :text="q.t" /></h2>
              <button
                v-if="q.k < 3"
                class="option"
                v-for="(opt, i) in q.o"
                :key="frame + '/' + i"
                :class="{
                  selected: !shown && pick.includes(ABC[i]),
                  good:
                    shown &&
                    !exam &&
                    q.a.includes(ABC[i]) &&
                    verdict(i) !== '漏选',
                  missed: verdict(i) === '漏选',
                  bad:
                    shown &&
                    !exam &&
                    pick.includes(ABC[i]) &&
                    !q.a.includes(ABC[i]),
                }"
                @click="choose(ABC[i])"
              >
                <b>{{ ABC[i] }}</b><span class="option-copy"
                  ><Rich :text="opt" /></span
                ><strong v-if="verdict(i)" class="verdict"
                  ><component
                    :is="
                      verdict(i) === '错选'
                        ? X
                        : verdict(i) === '漏选'
                          ? CircleAlert
                          : Check
                    "
                  />{{ verdict(i) }}</strong
                >
              </button>
              <textarea
                v-else
                rows="4"
                :disabled="shown"
                v-model="pick"
                @input="persist"
                placeholder="输入答案，多空用分号分隔"
              ></textarea>
              <small v-if="q.k === 1 && !shown"
                >已选择 {{ pick.length }} 项</small
              >
              <aside v-if="shown && !exam" role="status">
                <div v-if="feedback">
                  <strong class="miss-text" v-if="feedback.missed"
                    >漏选 {{ feedback.missed }}　</strong
                  ><strong class="bad" v-if="feedback.extra"
                    >错选 {{ feedback.extra }}</strong
                  >
                  <div>你的答案　{{ pick }}</div>
                </div>
                <b v-if="result !== null"
                  >{{ result ? "回答正确" : "回答错误" }}　</b
                >参考答案　<Rich :text="answer" /><Rich :text="q.ax" />
                <p><Rich :text="q.x" /></p>
              </aside>
              <div class="spread">
                <button :disabled="saving || ending" @click="requestFinish">
                  {{ exam ? "交卷" : "结束练习" }}
                </button>
                <div class="row choice-actions">
                  <button
                    v-if="canMark && editableMark"
                    :class="{ fuzzy: marked }"
                    :aria-pressed="marked"
                    :disabled="saving || ending"
                    @click="toggleMark"
                  >
                    {{ marked ? "✓ 模糊" : "模糊" }}
                  </button>
                  <button
                    class="solid"
                    v-if="!shown"
                    :disabled="!pick"
                    @click="submit()"
                  >
                    提交答案</button
                  ><button
                    class="solid"
                    v-else
                    :disabled="saving"
                    @click="next"
                  >
                    {{
                      session.count >= session.ids.length ||
                      (session.mode === "背题模式" &&
                        session.i + 1 === session.ids.length)
                        ? "完成练习"
                        : "下一题"
                    }}<ArrowRight />
                  </button>
                </div></div
            ></template>
            <QuestionNote
              v-if="!exam"
              @focusin="stopAuto"
              :key="q.id"
              :value="note(q.id)"
              :save="writer(q.id)"
            />
          </section>
        </template>
        <section v-if="details" id="study-log">
          <button @click="routes.back">关闭记录</button>
          <QuestionType :kind="details.x.k" />
          <h3><Rich :text="details.x.t" /></h3>
          <QuestionNote
            :key="details.x.id"
            :value="note(details.x.id)"
            :save="writer(details.x.id)"
          />
          <div v-if="details.x.k === 1" class="row">
            <small v-for="key in ['正确', '漏选', '错选', '混合']"
              >{{ key === "混合" ? "漏选并错选" : key }}
              {{ details.multi?.[key] || 0 }}</small
            >
          </div>
          <p>
            已学习 {{ state(details.x).count }} 次　会
            {{ state(details.x).known || 0 }}　不会
            {{ state(details.x).forgotten || 0 }}　模糊
            {{ state(details.x).fuzzy || 0 }}
          </p>
          <p>
            下次复习
            {{ new Date(state(details.x).due).toISOString().slice(0, 10) }} ·
            最近 100 条记录
          </p>
          <p v-for="e in details.rows">
            {{ new Date(e.time).toLocaleString() }}　{{ ratings[e.rating] }}
          </p>
        </section>
        <template v-if="page === 3 && bank">
          <section>
            <h3>
              {{ total && done === total ? "本轮已全部完成" : "本轮覆盖进度" }}
              · {{ percent }}%
            </h3>
            <p>
              已刷 {{ done }} / {{ total }}　未刷 {{ missing.length }}　错题
              {{ metrics.wrong }}　首次客观题正确率 {{ firstRate }}
            </p>
            <div class="row" v-if="missing.length">
              <button class="solid" @click="start('未刷练习', null, missing)">
                继续刷完
              </button>
            </div>
            <details class="manage" v-if="missing.length">
              <summary>查看未刷题</summary>
              <div class="row">
                <SelectMenu
                  :title="groupName"
                  v-model="missChapter"
                  :items="[
                    { value: '', label: '全部' + groupName },
                    ...Array.from(new Set(missing.map((x) => x.c)), (c) => ({
                      value: c,
                      label: c,
                    })),
                  ]"
                />
                <SelectMenu
                  title="题型"
                  question-types
                  v-model="missKind"
                  :items="[
                    { value: '', label: '全部题型' },
                    ...kinds.map((label, value) => ({ label, value })),
                  ]"
                />
                <button
                  :disabled="!unvisited.length"
                  @click="start('未刷练习', null, unvisited)"
                >
                  开始剩余 {{ unvisited.length }} 题
                </button>
              </div>
              <button
                class="list"
                v-for="x in unvisited.slice(missPage, missPage + 30)"
                @click="start('单题练习', x)"
              >
                <QuestionType :kind="x.k" />{{ x.c }} · {{ x.n }}
                <Rich :text="x.t" small />
              </button>
              <button :disabled="!missPage" @click="missPage -= 30">
                上一页</button
              ><button
                :disabled="missPage + 30 >= unvisited.length"
                @click="missPage += 30"
              >
                下一页
              </button>
            </details>
            <div v-else class="row">
              <button @click="start('错题训练')">复习错题</button
              ><button @click="reset('round')">开始新一轮</button>
            </div>
            <p v-if="bank.conflicts?.size">
              已保留 {{ bank.conflicts.size }} 条重复提交记录，未重复计分。
            </p>
          </section>
          <section>
            <h3>记忆分布　·　简答题掌握率 {{ memory.mastery }}</h3>
            <div class="distribution">
              <div v-for="(n, i) in memory.levels">
                <span>{{
                  ["未学习", "不会", "模糊", "初步掌握", "熟悉", "熟练"][i]
                }}</span><progress :value="n" :max="total || 1"></progress
                >{{ n }}
              </div>
            </div>
            <h3>未来七天复习</h3>
            <div class="distribution">
              <div v-for="(n, i) in memory.future">
                <span>{{ i ? i + " 天后" : "今天" }}</span><progress
                  :value="n"
                  :max="Math.max(1, ...memory.future)"
                ></progress
                >{{ n }}
              </div>
            </div>
          </section>

          <section>
            <h3>
              累计 {{ bank.attempts }} 次作答　·　客观题正确率
              {{ metrics.accuracy }}
            </h3>
            <div v-for="[c, v] in chapterStats">
              <p>
                {{ c }}　{{ v.done }} / {{ v.total }}　{{
                  v.count ? Math.round((100 * v.right) / v.count) + "%" : "未答"
                }}
              </p>
              <progress :value="v.done" :max="v.total"></progress>
            </div>
          </section>
          <section>
            <h3>练习记录</h3>
            <p v-for="s in scores">
              {{ new Date(s.time).toLocaleString() }}　{{ s.mode }}　答对
              {{ s.hits }} / {{ s.total - (s.subjective || 0) }}　自评
              {{ s.subjective || 0 }}　未答 {{ s.total - s.count }}
            </p>
            <h3>最近作答</h3>
            <p v-for="e in history.slice(-50).reverse()">
              <button
                v-if="lookup.has(e.q)"
                @click="showHistory(lookup.get(e.q))"
              >
                学习记录
              </button>
              {{ e.subjective ? "自评" : e.ok ? "✓" : "×" }}　<Rich
                :text="lookup.get(e.q)?.t || '历史题目'"
                small
              />　{{ e.pick }}
            </p>
            <button class="bad" @click="reset('reset')">重置本题库进度</button>
          </section>
        </template>
        <template v-if="page === 4">
          <Profile
            ><CloudSettings
              :bound="bound"
              :cloud-state="cloudState"
              :sync-label="syncLabel"
              :binding-step="bindingStep"
              :recent="recent"
              :cloud-summary="cloudSummary"
              :syncing="syncing"
              :auto="config.auto"
              :conflict="conflict"
              :settings-open="settingsOpen"
              :board-status="stats?.boardStatus"
              :blocked="blocked"
              @auto="changeAuto"
              @tap="tapCloud"
              @toggle="openSettings"
              @transfer="showSheet('transfer')"
            >
              <details class="manage" v-if="diagnostic">
                <summary>查看错误详情</summary>
                <p>{{ diagnostic.reason }}</p>
                <small
                  >{{ diagnostic.platform }} · {{ diagnostic.step }}
                  <template v-if="diagnostic.status">
                    · HTTP {{ diagnostic.status }}</template
                  >
                  · 授权复核 {{ diagnostic.retries }} 次
                  <template v-if="diagnostic.ms != null">
                    · {{ diagnostic.ms }} ms</template
                  ></small
                >
              </details>
              <button v-if="canStop" class="outline" @click="stopSync">
                停止同步
              </button>
              <button
                v-else-if="paused && bound"
                class="outline"
                @click="tapCloud"
              >
                继续同步
              </button>
              <button
                v-else-if="boardBusy"
                class="outline"
                @click="background?.abort()"
              >
                停止更新仓库首页
              </button>
              <Transition name="fold"
                ><div v-if="settingsOpen" class="sync-body">
                  <div v-if="bound" class="connection">
                    <a
                      :href="bound.repo"
                      target="_blank"
                      rel="noopener noreferrer"
                      >{{ bound.repo }} ↗</a
                    >
                    <p>
                      {{ bound.branch }} ·
                      {{ bound.public ? "公共仓库" : "私有仓库" }} ·
                      {{
                        vault
                          ? usePassword
                            ? "密码加密"
                            : "设备加密"
                          : token
                            ? "仅本次授权"
                            : "未保存令牌"
                      }}
                    </p>
                  </div>
                  <fieldset :disabled="!!syncing">
                    <template v-if="!bound">
                      <div class="form">
                        <strong>仓库地址</strong>
                        <input
                          aria-label="仓库地址"
                          v-model.trim="config.url"
                          placeholder="https://gitee.com/用户名/数据仓库"
                          autocomplete="off"
                        /></div
                    ></template>
                    <template v-if="!bound || !token || editing">
                      <strong>访问令牌</strong>
                      <div class="auth-row">
                        <input
                          :type="showToken ? 'text' : 'password'"
                          v-model="draft"
                          autocomplete="off"
                          placeholder="仓库访问令牌"
                          aria-label="仓库访问令牌"
                        />
                        <button @click="showToken = !showToken">
                          {{ showToken ? "隐藏" : "显示" }}
                        </button>
                      </div>
                    </template>
                    <label class="auto-switch option-switch"
                      ><input
                        type="checkbox"
                        :checked="remember"
                        @change="changeRemember"
                      />记住访问令牌</label
                    >
                    <small>{{
                      remember
                        ? "在此浏览器加密保存。共用设备建议取消勾选。"
                        : "仅当前页面使用令牌，刷新后仍记住仓库。"
                    }}</small>
                    <label v-if="!bound" class="auto-switch option-switch"
                      ><input
                        type="checkbox"
                        :checked="config.auto"
                        @change="changeAuto"
                      />自动同步</label
                    >
                    <template v-if="!bound">
                      <label class="auto-switch option-switch"
                        ><input
                          type="checkbox"
                          :checked="boardEnabled"
                          @change="setBoard"
                        />在仓库首页展示学习进度</label
                      >
                      <small
                        >{{
                          boardEnabled
                            ? "私有仓库将整份覆盖绑定分支的 README.md。"
                            : ""
                        }}绑定后会合并并同步本机与仓库数据。</small
                      >
                    </template>
                    <SelectMenu
                      v-if="branchChoices.length && !bound"
                      title="同步分支"
                      :items="
                        branchChoices.map((value) => ({ value, label: value }))
                      "
                      v-model="config.branch"
                    />
                    <details
                      class="manage"
                      v-if="!bound || editing || !token"
                      :open="!!bound && usePassword"
                    >
                      <summary>高级设置</summary>
                      <label v-if="!bound && !branchChoices.length"
                        >同步分支<input
                          v-model.trim="config.branch"
                          placeholder="自动识别"
                      /></label>
                      <div v-if="remember && (!bound || editing || !token)">
                        <label class="auto-switch option-switch"
                          ><input
                            type="checkbox"
                            v-model="usePassword"
                          />使用本地密码加密（每次打开需解锁）</label
                        >
                        <input
                          v-if="usePassword"
                          type="password"
                          v-model="pass"
                          autocomplete="off"
                          :placeholder="
                            vault
                              ? '输入本地密码解锁'
                              : '设置至少 10 个字符的密码'
                          "
                          @keyup.enter="connect()"
                        />
                      </div>
                    </details>
                    <p v-if="inspection && bound && testResult">
                      可读取 {{ inspection.repo }} · {{ inspection.branch }} ·
                      {{ inspection.public ? "公共" : "私有" }} ·
                      {{ inspection.hasData ? "已有数据" : "未发现同步索引" }} ·
                      {{
                        inspection.hasReadme ? "已有 README" : "无 README"
                      }}。写入权限以实际同步为准。
                    </p>
                    <div class="row">
                      <button
                        v-if="bound"
                        class="outline"
                        @click="connect(true)"
                      >
                        测试连接
                      </button>
                      <button
                        v-if="!bound || editing || !token"
                        class="solid"
                        @click="connect()"
                      >
                        {{
                          !bound
                            ? syncing || "绑定并同步"
                            : editing
                              ? "保存并同步"
                              : "连接并同步"
                        }}
                      </button>

                      <button v-if="editing && token" @click="cancelEdit">
                        取消修改
                      </button>
                    </div>
                    <details v-if="bound" class="manage">
                      <summary>管理仓库配置</summary>
                      <button @click="editing = true">
                        更新令牌或加密方式
                      </button>
                      <button v-if="vault || token" @click="forget()">
                        清除访问令牌
                      </button>
                      <button @click="forget(true)">解除绑定</button>
                      <button @click="migrate">更换仓库并迁移本地数据</button>
                    </details>
                  </fieldset>
                  <SyncGuide
                    :model-value="guideOpen"
                    @update:model-value="toggleGuide"
                    :url="config.url"
                  />

                  <details class="manage" ref="syncDetails" v-if="bound">
                    <summary>同步详情</summary>
                    <small
                      >{{
                        lastSync
                          ? new Date(lastSync).toLocaleString()
                          : "尚未同步"
                      }}
                      · 待上传 {{ pending }} 条</small
                    >
                    <p v-if="stats">
                      数据同步 {{ stats.elapsedMs }} ms · 请求
                      {{ stats.dataRequests }} 次 · 峰值并发
                      {{ stats.parallel || 0 }} · 重试
                      {{ stats.retries || 0 }} 次
                    </p>
                    <p v-if="stats">
                      复用 {{ stats.hits || 0 }} 个资源 · 批量提交
                      {{ stats.batched || 0 }} 个文件 <br /><template
                        v-for="(ms, name) in stats.phases"
                        :key="name"
                        >{{ name }} {{ ms }} ms<br
                      /></template>
                      含首页更新共 {{ stats.requests }} 次 · 上传
                      {{ stats.sent }} B · 下载 {{ stats.received }} B
                    </p>
                  </details>
                  <details class="manage board-settings" v-if="bound">
                    <summary>仓库首页展示</summary>
                    <label
                      ><input
                        type="checkbox"
                        :checked="boardEnabled && !bound?.public"
                        :disabled="!!syncing || bound?.public"
                        @change="setBoard"
                      />
                      在仓库首页展示学习进度</label
                    >
                    <p>
                      {{
                        bound?.public
                          ? "公共仓库仅允许手动确认后生成。"
                          : "展示题库名、章节和学习统计，更新会整份覆盖此分支的 README.md。关闭后不会删除已有的首页内容。"
                      }}
                    </p>
                    <small v-if="boardTime"
                      >本机最近写入
                      {{ new Date(boardTime).toLocaleString() }}　</small
                    >
                    <small role="status">{{ stats?.boardStatus }}</small>
                    <div class="row">
                      <button
                        class="outline"
                        :disabled="!!syncing || !token"
                        @click="sync(true, true)"
                      >
                        立即更新仓库首页
                      </button>
                      <a
                        v-if="bound"
                        :href="bound.repo"
                        target="_blank"
                        rel="noopener noreferrer"
                        >查看个人仓库 ↗</a
                      >
                    </div>
                  </details>
                </div></Transition
              >
            </CloudSettings>

            <PreferenceSettings
              :displayed-mode="displayedMode"
              :dark="dark"
              :practice="practice"
              :delay-options="delayOptions"
              :choose-theme="chooseTheme"
            />
            <Storage :banks="catalog" />
            <DataManagement
              :bound="bound"
              :syncing="syncing"
              @backup="backup"
              @restore="readFile($event, restore)"
              @transfer="showSheet('transfer')"
            />
            <h2>反馈与交流</h2>
            <section class="contribute">
              <p>欢迎提出建议、反馈使用中遇到的问题，或分享你整理的题库。</p>
              <a
                href="https://github.com/Telos-NULL/Praxis/issues"
                target="_blank"
                rel="noopener noreferrer"
                >前往 GitHub Issues <ArrowRight
              /></a>
            </section>
            <AboutPraxis
              :version="version"
              :online="onlineRelease"
              :latest="latest"
              :status="status"
              :checked="checked"
              :available="available"
              :checking="checking"
              @check="checkUpdate(true)"
              @show="
                safeUpdate ? show() : message('请先结束考试或等待保存完成')
              "
            />
          </Profile>
        </template>
      </template>
    </main>
  </div>
</template>
