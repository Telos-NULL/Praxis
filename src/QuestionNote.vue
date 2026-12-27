<script setup>
import { ref, watch, onBeforeUnmount, onMounted, nextTick } from "vue";
import { NotebookPen, ChevronDown } from "@lucide/vue";
const p = defineProps(["value", "save"]);
const editing = ref(false),
  folded = ref(false),
  draft = ref(p.value),
  field = ref(),
  status = ref("");
const emit = defineEmits(["editing"]);
watch(editing, (v) => emit("editing", v));
let timer,
  last = p.value,
  seq = 0;
watch(
  () => p.value,
  (v) => {
    if (
      !editing.value ||
      (draft.value.trim() === last && status.value !== "保存中")
    )
      draft.value = last = v;
  },
);
function open() {
  editing.value = true;
  folded.value = false;
  nextTick(() => field.value?.focus());
}
function schedule(e) {
  if (e.isComposing) return;
  clearTimeout(timer);
  status.value = "待保存";
  timer = setTimeout(flush, 500);
}
async function flush() {
  clearTimeout(timer);
  const text = draft.value.trim();
  if (text === last) {
    if (status.value === "待保存") status.value = "";
    return;
  }
  const n = ++seq;
  last = text;
  status.value = "保存中";
  try {
    await p.save(text);
    if (n === seq && draft.value.trim() === text) status.value = "已保存";
  } catch {
    if (n === seq) {
      last = p.value;
      status.value = "保存失败，请重试";
      editing.value = true;
    }
  }
}
onMounted(() => window.addEventListener("pagehide", flush));
onBeforeUnmount(() => {
  window.removeEventListener("pagehide", flush);
  flush();
});
</script>
<template>
  <div class="personal">
    <div class="spread">
      <button
        v-if="!editing"
        @click="value ? (folded = !folded) : open()"
        :aria-expanded="!!value && !folded"
      >
        <NotebookPen :size="17" />{{ value ? "我的备注" : "添加备注"
        }}<ChevronDown
          v-if="value"
          :size="15"
          :style="{ transform: folded ? '' : 'rotate(180deg)' }"
        />
      </button>
      <button v-if="value && !editing" @click="open">编辑备注</button>
      <small v-if="editing">个人备注 · {{ status || "自动保存" }}</small>
      <button
        v-if="editing"
        @click="
          flush();
          editing = false;
        "
      >
        完成
      </button>
    </div>
    <textarea
      v-if="editing"
      ref="field"
      rows="4"
      maxlength="32000"
      aria-label="个人备注"
      placeholder="记录易错点、解题思路…"
      v-model="draft"
      @input="schedule"
      @blur="flush"
    />
    <p v-else-if="value && !folded">{{ value }}</p>
  </div>
</template>
<style scoped>
.personal {
  margin-top: 12px;
  border-top: 1px solid var(--line);
  padding-top: 6px;
}
.personal button {
  padding: 7px 4px;
  color: var(--green);
  font-size: 14px;
}
.personal p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin: 4px 0 10px;
  color: var(--ink);
  text-align: left;
}
textarea {
  resize: vertical;
  font-size: 16px;
  scroll-margin-bottom: 120px;
}
</style>
