<script setup>
import { SlidersHorizontal, Contrast } from "@lucide/vue";
import SelectMenu from "./SelectMenu.vue";
import ToggleSwitch from "./ToggleSwitch.vue";
import { themes, prefs } from "./theme.js";
defineProps([
  "displayedMode",
  "dark",
  "practice",
  "delayOptions",
  "chooseTheme",
]);
</script>
<template>
  <h2>偏好设置</h2>
  <section>
    <h3><Contrast />外观模式</h3>
    <div
      class="theme-tabs"
      role="group"
      aria-label="外观模式"
      :style="{
        '--tab': themes.findIndex((t) => t.id === displayedMode),
      }"
    >
      <button
        v-for="t in themes"
        :key="t.id"
        :aria-pressed="displayedMode === t.id"
        @click="chooseTheme(t.id, $event)"
      >
        <component :is="t.icon" />{{ t.label
        }}{{ t.id === "system" ? "" : "模式" }}
      </button>
    </div>
    <p v-if="displayedMode === 'system'">
      当前为{{ dark ? "夜间" : "白天" }}模式
    </p>
    <label class="auto-switch theme-motion"
      >主题切换动画<input
        type="checkbox"
        role="switch"
        v-model="prefs.themeAnimation"
    /></label>

    <details class="manage">
      <summary><SlidersHorizontal />刷题设置</summary>
      <ToggleSwitch v-model="practice.auto">答对后自动下一题</ToggleSwitch>
      <div v-if="practice.auto" class="spread">
        切题延迟<SelectMenu
          v-if="practice.auto"
          title="自动下一题延迟"
          :items="delayOptions"
          v-model="practice.delay"
        />
      </div>
      <ToggleSwitch v-model="practice.align">新题目自动上移</ToggleSwitch>
      <ToggleSwitch v-model="practice.motion">切题动画</ToggleSwitch>
    </details>
  </section>
</template>
