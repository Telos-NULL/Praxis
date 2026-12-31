<script setup>
import { computed, watch, ref } from "vue";
import { ChevronDown, NotebookPen, Download } from "@lucide/vue";
import QuestionNote from "./QuestionNote.vue";
import QuestionPreview from "./QuestionPreview.vue";
import QuestionType from "./QuestionType.vue";
import SelectMenu from "./SelectMenu.vue";
import ToggleSwitch from "./ToggleSwitch.vue";
import { kinds } from "./book.js";
import { imagePattern } from "./assets.js";
const p = defineProps([
  "fuzzy",
  "rows",
  "filters",
  "note",
  "save",
  "groupName",
]);
defineEmits(["train", "remove", "export"]);
const f = p.filters;
const editing = ref("");
const groups = computed(() => [
  { label: "全部分组", value: "" },
  ...Array.from(new Set(p.rows.map((x) => x.c)), (value) => ({
    label: value,
    value,
  })),
]);
const types = [
  { label: "全部题型", value: "" },
  ...kinds.map((label, value) => ({ label, value })),
];
const matches = computed(() => {
  const term = f.query.trim().toLowerCase();
  return p.rows.filter(
    (x) =>
      (!f.group || x.c === f.group) &&
      (f.kind === "" || x.k === f.kind) &&
      (!f.notes || p.note(x.id)) &&
      (!term ||
        [x.n, x.t, ...x.o, p.note(x.id)]
          .join(" ")
          .toLowerCase()
          .includes(term)),
  );
});
// Keep the editor mounted when a change stops matching the search.
const visible = computed(() =>
  editing.value && f.open === editing.value
    ? p.rows.filter((x) => x.id === editing.value || matchedIds.value.has(x.id))
    : matches.value,
);
const matchedIds = computed(() => new Set(matches.value.map((x) => x.id)));
watch(
  () => [f.query, f.group, f.kind, f.notes],
  () => {
    editing.value = "";
    f.limit = 30;
    f.open = "";
  },
);
function reset() {
  Object.assign(f, { query: "", group: "", kind: "", notes: false });
}
</script>
<template>
  <section class="wrong-book">
    <div class="spread" v-if="rows.length">
      <strong>{{ fuzzy ? "模糊题集" : "错题集" }}</strong>
      <div class="row">
        <button :disabled="!matches.length" @click="$emit('export', matches)">
          <Download />导出
        </button>
        <button
          class="solid"
          :disabled="!matches.length"
          @click="$emit('train', matches)"
        >
          开始训练
        </button>
      </div>
    </div>
    <template v-if="rows.length">
      <div class="row filters">
        <input
          type="search"
          v-model="f.query"
          placeholder="搜索题号、题目或备注"
        />
        <SelectMenu :title="groupName" v-model="f.group" :items="groups" />
        <SelectMenu
          title="题型"
          v-model="f.kind"
          :items="types"
          question-types
        />
        <ToggleSwitch v-model="f.notes">有备注</ToggleSwitch>
      </div>
      <div class="spread" v-if="f.query || f.group || f.kind !== '' || f.notes">
        <small>匹配 {{ matches.length }} 道题</small>
        <button @click="reset">清除筛选</button>
      </div>
      <p v-if="!visible.length">
        没有符合条件的{{ fuzzy ? "模糊题" : "错题" }}，试试其他筛选条件。
      </p>
      <div v-for="x in visible.slice(0, f.limit)" :key="x.id" class="entry">
        <button
          class="list"
          :aria-expanded="f.open === x.id"
          @click="
            editing = '';
            f.open = f.open === x.id ? '' : x.id;
          "
        >
          <span class="summary"
            ><span class="row"
              ><QuestionType :kind="x.k" /><small>{{ x.n }} · {{ x.c }}</small
              ><NotebookPen v-if="note(x.id)" :size="16" aria-label="有备注"
            /></span>
            <span v-if="f.open !== x.id" class="copy">{{
              x.t.replace(imagePattern, "[图片]")
            }}</span></span
          >
          <ChevronDown
            :size="18"
            :style="{ transform: f.open === x.id ? 'rotate(180deg)' : '' }"
          />
        </button>
        <div v-if="f.open === x.id" class="expanded">
          <QuestionPreview :q="x" compact />
          <QuestionNote
            @editing="editing = $event ? x.id : ''"
            :value="note(x.id)"
            :save="save(x.id)"
          />
          <button @click="$emit('remove', x)">
            移出{{ fuzzy ? "模糊题集" : "错题集" }}
          </button>
        </div>
      </div>
      <button v-if="matches.length > f.limit" @click="f.limit += 30">
        加载更多
      </button>
    </template>
    <p v-else-if="fuzzy">
      当前题库暂无模糊题。标记为模糊的题目会自动收录到这里。
    </p>
    <p v-else>当前题库暂无错题。答错的题目会自动收录到这里。</p>
  </section>
</template>
<style scoped>
.wrong-book > .spread:first-child {
  flex-wrap: wrap;
}
.filters {
  display: flex;
  margin-top: 16px;
}
.filters input {
  flex: 1 1 220px;
}
.entry {
  margin: 10px 0;
  border: 1px solid var(--line);
  border-radius: 14px;
}
.entry .list {
  margin: 0;
  border: 0;
  white-space: normal;
}
.entry .list[aria-expanded="true"] {
  background: var(--soft);
  color: var(--green);
}
.summary {
  flex: 1;
  min-width: 0;
}
.copy {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin-top: 6px;
}
.expanded {
  padding: 14px;
}
.expanded > button {
  color: var(--muted);
  font-size: 14px;
  padding: 6px 4px;
}
@media (max-width: 550px) {
  .wrong-book > .spread button {
    padding: 8px;
    gap: 4px;
  }
  .filters input {
    flex-basis: 100%;
  }
  .entry .list {
    padding: 12px;
  }
}
</style>
