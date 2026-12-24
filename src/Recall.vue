<script setup>
import Rich from "./Rich.vue";
import { ref, onMounted, onUnmounted } from "vue";
import { Check, X, HelpCircle, Eye } from "@lucide/vue";
import { dayKey, forecast, ratings, practiceModes } from "./memory.js";
const p = defineProps([
  "q",
  "state",
  "mode",
  "saving",
  "remaining",
  "revealed",
]);
const emit = defineEmits(["reveal", "rate", "finish", "next"]);
const back = p.mode === "背题模式",
  open = ref(back || p.revealed),
  choice = ref("");
const icons = { known: Check, forgotten: X, fuzzy: HelpCircle };
function label(key) {
  const day = dayKey(Date.now()),
    v = forecast(p.state, key, day);
  if (v.need && v.repeats < 5) {
    if (practiceModes.includes(p.mode) && p.remaining)
      return Math.min(p.remaining, v.gap) + " 题后";
    return "待巩固";
  }
  return v.dueDay - day + " 天后";
}
function reveal() {
  open.value = true;
  emit("reveal");
}
function rate(key) {
  if (!open.value || back || p.saving) return;
  choice.value = key;
  emit("rate", key);
}
function keydown(e) {
  if (
    document.querySelector("dialog[open]") ||
    e.repeat ||
    e.altKey ||
    e.metaKey ||
    e.ctrlKey ||
    e.target.closest("input,textarea,select")
  )
    return;
  if (
    !open.value &&
    [" ", "Enter"].includes(e.key) &&
    !e.target.closest("button")
  ) {
    e.preventDefault();
    reveal();
  }
  if (open.value && ["1", "2", "3"].includes(e.key))
    rate(Object.keys(ratings)[Number(e.key) - 1]);
}
onMounted(() => {
  window.addEventListener("keydown", keydown);
});
onUnmounted(() => window.removeEventListener("keydown", keydown));
</script>
<template>
  <button class="front" v-if="!open" @click="reveal">
    <strong><Rich :text="q.t" /></strong><span><Eye /> 单击查看答案</span>
  </button>
  <div v-else class="solution">
    <div>
      <h2 class="stem"><Rich :text="q.t" /></h2>
      <article>
        <b>参考答案</b>
        <p><Rich :text="q.a" /></p>
        <template v-if="q.x"
          ><b>解析</b>
          <p><Rich :text="q.x" /></p
        ></template>
      </article>
    </div>
    <div class="rail" v-if="!back">
      <button
        v-for="(title, key, i) in ratings"
        :class="[key, { picked: choice === key }]"
        :disabled="saving"
        @click="rate(key)"
        :aria-label="title"
      >
        <component :is="icons[key]" /><strong>{{ title }}</strong
        ><small>{{ label(key) }}</small>
      </button>
    </div>
  </div>
  <div class="spread">
    <button :disabled="saving" @click="emit('finish')">
      {{ mode === "模拟考试" ? "交卷" : "结束练习" }}</button><button
      v-if="back"
      class="solid"
      @click="$emit('next')"
    >
      {{ remaining ? "下一题" : "完成练习" }}
    </button>
  </div>
</template>
