<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import { Library, RefreshCw, X, Search } from "@lucide/vue";
import { catalog, available, downloadBank } from "./library.js";
const props = defineProps(["active", "online"]);
const emit = defineEmits(["close", "import"]);
const banks = ref([]),
  filter = ref(""),
  query = ref(""),
  status = ref(""),
  busy = ref(false),
  loading = ref(""),
  failed = ref(""),
  controller = new AbortController();
const categories = computed(() => [
  ...new Set(banks.value.map((x) => x.category)),
]);
const visible = computed(() =>
  banks.value.filter(
    (x) =>
      (!filter.value || filter.value === x.category) &&
      [x.name, x.shortName, x.category]
        .join(" ")
        .toLowerCase()
        .includes(query.value.trim().toLowerCase()),
  ),
);
const local = computed(
  () =>
    new Map(
      props.active
        .filter((s) => s.bank.source)
        .map((s) => [s.bank.source.id, s]),
    ),
);
function action(b) {
  const s = local.value.get(b.id);
  if (s?.bank.source.hash === b.hash) return "已导入";
  if (failed.value === b.id) return "重新下载";
  if (s) return "更新题库";
  if (props.active.some((v) => v.bank.meta[0] === b.name))
    return "检查已有题库";
  return "导入";
}
async function refresh() {
  busy.value = true;
  status.value = "正在获取题库…";
  try {
    const result = await catalog();
    banks.value = await Promise.all(
      result.banks.map(async (b) => ({ ...b, ready: await available(b) })),
    );
    if (!categories.value.includes(filter.value)) filter.value = "";
    status.value = result.cached
      ? "正在显示缓存列表，未缓存的题库需要联网下载。"
      : "";
  } catch (e) {
    status.value = e.message;
  } finally {
    busy.value = false;
  }
}
async function load(b) {
  loading.value = b.id;
  status.value = "";
  try {
    const file = await downloadBank(b, controller.signal);
    if (!controller.signal.aborted)
      emit("import", file, { id: b.id, hash: b.hash });
  } catch (e) {
    status.value = navigator.onLine ? e.message : "当前离线，请联网后重试";
    failed.value = b.id;
  } finally {
    loading.value = "";
  }
}
onMounted(refresh);
onBeforeUnmount(() => controller.abort());
</script>
<template>
  <div class="spread">
    <h2><Library /> 公共题库</h2>
    <div class="row">
      <button :disabled="busy || !!loading" @click="refresh">
        <RefreshCw />刷新</button
      ><button aria-label="关闭公共题库" @click="emit('close')"><X /></button>
    </div>
  </div>
  <div class="finder">
    <Search /><input
      v-model="query"
      placeholder="搜索名称、简称或分类"
      aria-label="搜索公共题库"
    />
  </div>
  <div class="row categories">
    <button :class="{ selected: !filter }" @click="filter = ''">全部</button
    ><button
      v-for="c in categories"
      :class="{ selected: filter === c }"
      @click="filter = c"
    >
      {{ c }}
    </button>
  </div>
  <p v-if="status" role="status">{{ status }}</p>
  <small v-else>共 {{ visible.length }} 个题库</small>
  <div class="library-item" v-for="b in visible" :key="b.id">
    <span class="tag">{{ b.category }}</span>
    <h3>{{ b.shortName || b.name }}</h3>
    <p v-if="b.shortName && b.name !== b.shortName">{{ b.name }}</p>
    <strong
      >{{ b.count }} 题 · {{ b.chapters }} {{ b.groupName || "章节" }}</strong
    >
    <small v-if="b.version"> · {{ b.version }}</small>
    <div class="row">
      <small v-for="(n, k) in b.types">{{ k }} {{ n }}</small>
    </div>
    <div class="spread">
      <small
        >{{ b.ready ? "已缓存" : Math.ceil(b.size / 1024) + " KB" }}
        {{
          local.has(b.id) && action(b) === "更新题库"
            ? "· 本地 " + local.get(b.id).bank.count + " 题"
            : ""
        }}</small
      >
      <button
        class="solid"
        :disabled="
          busy || !!loading || action(b) === '已导入' || (!b.ready && !online)
        "
        @click="load(b)"
      >
        {{
          loading === b.id
            ? "下载校验中…"
            : !online && !b.ready && action(b) !== "已导入"
              ? "等待联网"
              : action(b)
        }}
      </button>
    </div>
  </div>
</template>
<style scoped>
.finder {
  display: flex;
  align-items: center;
  background: var(--bg);
  border-radius: 12px;
  padding-left: 14px;
  color: var(--muted);
}
.finder input {
  background: none;
  border: none;
  flex: 1;
}
.categories {
  display: flex;
  margin: 14px 0;
}
.library-item {
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 20px;
  margin-top: 12px;
  background: var(--bg);
}
.library-item h3 {
  margin: 10px 0 4px;
  font-size: 21px;
}
.library-item p {
  margin: 0 0 12px;
}
.library-item .spread {
  border-top: 1px solid var(--line);
  margin-top: 14px;
  padding-top: 12px;
  align-items: center;
}
.library-item .row {
  display: flex;
  margin-top: 6px;
}
</style>
