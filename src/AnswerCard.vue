<script setup>
import Rich from "./Rich.vue";
import {
  ref,
  computed,
  onMounted,
  onBeforeUnmount,
  nextTick,
  watch,
} from "vue";
const p = defineProps(["rows", "current", "mode", "exam", "grading", "report"]);
const emit = defineEmits(["close", "jump", "submit"]);
const filter = ref("全部"),
  number = ref(""),
  viewport = ref(),
  top = ref(0),
  height = ref(480),
  cols = ref(6);
const tones = {
  正确: "good",
  会: "good",
  已查看: "good",
  错误: "bad",
  不会: "bad",
  错选: "bad",
  漏选: "warn",
  模糊: "warn",
  混合: "mixed",
  已答: "blue",
  草稿: "blue",
  待检查: "warn",
  待自评: "mixed",
};
const summary = computed(() => {
  const counts = new Map();
  let done = 0,
    right = 0,
    total = 0;
  for (const r of p.rows) {
    counts.set(r.status, (counts.get(r.status) || 0) + 1);
    if (r.done) done++;
    if (r.objective) total++;
    if (r.right) right++;
  }
  return {
    counts,
    done,
    accuracy: total ? Math.round((right * 1000) / total) / 10 : null,
  };
});
const filters = computed(() => [
  "全部",
  p.mode === "背题模式" ? "未查看" : "未答",
  ...(p.exam ? ["待检查"] : p.mode === "背题模式" ? [] : ["错题"]),
  "收藏",
]);
const groups = computed(() => [
  ...new Set(p.rows.map((r) => r.group).filter(Boolean)),
]);
const chapter = ref("");
const lines = computed(() => {
  const list = [];
  let group, row;
  for (const r of p.rows) {
    if (chapter.value && r.group !== chapter.value) continue;
    if (
      filter.value !== "全部" &&
      !(filter.value === "收藏"
        ? r.star
        : filter.value === "错题"
          ? r.wrong
          : filter.value === "待检查"
            ? r.status === "待检查"
            : !r.done)
    )
      continue;
    if (group !== r.group) {
      group = r.group;
      if (group) list.push({ title: group });
      row = null;
    }
    if (!row || row.items.length === cols.value) {
      row = { items: [] };
      list.push(row);
    }
    row.items.push(r);
  }
  return list;
});
const stride = 52;
const start = computed(() => Math.max(0, Math.floor(top.value / stride) - 2));
const visible = computed(() =>
  lines.value.slice(
    start.value,
    start.value + Math.ceil(height.value / stride) + 5,
  ),
);
function locate() {
  chapter.value = "";
  filter.value = "全部";
  nextTick(() => {
    const i = lines.value.findIndex((l) =>
      l.items?.some((r) => r.i === p.current),
    );
    if (viewport.value)
      top.value = viewport.value.scrollTop = Math.max(
        0,
        i * stride - height.value / 2 + 26,
      );
  });
}
let observer;
onMounted(() => {
  observer = new ResizeObserver(([{ contentRect: r }]) => {
    height.value = r.height;
    cols.value = r.width < 320 ? 5 : 6;
  });
  observer.observe(viewport.value);
  locate();
});
onBeforeUnmount(() => observer?.disconnect());
watch(cols, locate);
watch([filter, chapter], () => {
  top.value = viewport.value.scrollTop = 0;
});
const next = computed(() => {
  for (let n = 1; n <= p.rows.length; n++) {
    const r = p.rows[(p.current + n) % p.rows.length];
    if (!r.disabled && (p.grading ? r.status === "待自评" : !r.done))
      return r.i;
  }
  return -1;
});
function jump(i) {
  if (p.rows[i] && !p.rows[i].disabled) emit("jump", i);
}
</script>
<template>
  <div class="answer-card">
    <header class="spread">
      <h2>答题卡</h2>
      <button @click="emit('close')">关闭</button>
    </header>
    <div class="spread">
      <b>{{ mode }}</b><small
        >{{ summary.done }} / {{ rows.length
        }}<template v-if="summary.accuracy !== null"
          >　正确率 {{ summary.accuracy }}%</template
        ></small
      >
    </div>
    <progress :value="summary.done" :max="rows.length" />
    <div class="legend">
      <span
        v-for="[label, count] in summary.counts"
        :key="label"
        :data-tone="tones[label]"
        >{{ label === "混合" ? "漏选且错选" : label }} {{ count }}</span
      >
    </div>
    <div class="filters">
      <button
        v-for="f in filters"
        :key="f"
        :class="{ selected: f === filter }"
        @click="filter = f"
      >
        {{ f }}
      </button>
    </div>
    <div v-if="groups.length > 1" class="chapters">
      <button :class="{ selected: !chapter }" @click="chapter = ''">
        全部分组</button
      ><button
        v-for="g in groups"
        :key="g"
        :class="{ selected: g === chapter }"
        @click="chapter = g"
      >
        {{ g }}
      </button>
    </div>
    <form @submit.prevent="jump(number - 1)">
      <input
        type="number"
        v-model="number"
        placeholder="输入题号"
        aria-label="跳转题号"
        min="1"
        :max="rows.length"
        required
      /><button>跳转</button
      ><button type="button" @click="locate">定位当前题</button>
    </form>
    <div class="slots" ref="viewport" @scroll="top = $event.target.scrollTop">
      <p v-if="!lines.length">暂无符合条件的题目</p>
      <div :style="{ height: lines.length * stride + 'px' }">
        <div :style="{ transform: 'translateY(' + start * stride + 'px)' }">
          <div
            v-for="(line, n) in visible"
            :key="start + n"
            class="card-line"
            :style="{
              gridTemplateColumns: 'repeat(' + cols + ',minmax(0,1fr))',
            }"
          >
            <strong v-if="line.title" :title="line.title">{{
              line.title
            }}</strong>
            <button
              v-for="r in line.items"
              :key="r.i"
              :data-tone="tones[r.status]"
              :disabled="r.disabled"
              :aria-current="r.i === current ? 'step' : undefined"
              :aria-label="'第' + (r.i + 1) + '题，' + r.status"
              :title="r.status"
              @click="jump(r.i)"
            >
              {{ r.i + 1 }}
            </button>
          </div>
        </div>
      </div>
    </div>
    <div v-if="report" class="paper-result">
      <b>{{ current + 1 }}. <Rich :text="rows[current].question" /></b>
      <p>
        作答　{{ rows[current].pick || "未答" }}　参考答案　<Rich
          :text="rows[current].answer"
        />
      </p>
      <Rich :text="rows[current].explanation" /><slot />
    </div>
    <footer v-else class="spread">
      <button v-if="next >= 0" class="solid" @click="jump(next)">
        {{
          grading
            ? "继续自评"
            : mode === "背题模式"
              ? "下一道未查看"
              : "下一道未答题"
        }}</button><button v-if="exam" @click="emit('submit')">交卷</button
      ><button v-else-if="next < 0" class="solid" @click="emit('submit')">
        完成练习
      </button>
    </footer>
  </div>
</template>
<style scoped>
.paper-result {
  max-height: 24dvh;
  overflow: auto;
  background: var(--bg);
  padding: 12px;
  border-radius: 12px;
}
.answer-card {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  gap: 12px;
  isolation: isolate;
}
.answer-card h2,
.answer-card progress {
  margin: 0;
}
.answer-card header,
.answer-card footer {
  position: static;
  padding: 0;
  background: none;
  border: 0;
}
.answer-card form,
.filters,
.legend {
  display: flex;
  gap: 6px;
  align-items: center;
}
.chapters {
  display: flex;
  overflow-x: auto;
  flex-shrink: 0;
  scrollbar-width: thin;
}
.answer-card progress {
  appearance: none;
  border: 0;
  border-radius: 8px;
  height: 5px;
  overflow: hidden;
  background: var(--bg);
}
.answer-card progress::-webkit-progress-bar {
  background: var(--bg);
}
.answer-card progress::-webkit-progress-value {
  background: var(--green);
}
.legend {
  flex-wrap: wrap;
  font-size: 13px;
}
.answer-card button {
  padding: 7px 10px;
  white-space: nowrap;
  font-size: 14px;
}
.filters button {
  flex: 1;
  padding-inline: 3px;
}
.answer-card input {
  min-width: 0;
  flex: 1;
  padding: 7px 10px;
}
.slots {
  flex: 1;
  min-height: 110px;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  padding-inline: 4px;
}
.card-line {
  height: 52px;
  display: grid;
  gap: 7px;
  align-items: center;
}
.card-line strong {
  grid-column: 1/-1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 14px;
  color: var(--muted);
}
[data-tone="good"] {
  --tone: #13aa80;
}
[data-tone="bad"] {
  --tone: #ef5350;
}
[data-tone="warn"] {
  --tone: #f29b17;
}
[data-tone="mixed"] {
  --tone: #c154c1;
}
[data-tone="blue"] {
  --tone: #4589ed;
}
.legend span,
.card-line button {
  background: color-mix(in srgb, var(--tone, var(--muted)) 17%, var(--panel));
  color: color-mix(in srgb, var(--tone, var(--muted)) 45%, var(--ink));
  border-radius: 10px;
}
.legend span {
  padding: 3px 7px;
}
.card-line button {
  padding: 0;
  height: 41px;
  font-variant-numeric: tabular-nums;
  transition: transform 0.14s;
}
.card-line button[aria-current] {
  outline: 2px solid var(--green);
  outline-offset: 1px;
}
.card-line button:hover {
  box-shadow: inset 0 0 0 1px var(--green);
}
.card-line button:active {
  transform: scale(0.95);
}
@media (max-height: 650px) {
  .answer-card {
    gap: 5px;
  }
}
</style>
