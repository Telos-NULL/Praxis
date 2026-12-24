<script setup>
import { version as release } from "../package.json";
import { BookOpen } from "@lucide/vue";
defineProps([
  "version",
  "latest",
  "online",
  "status",
  "checked",
  "available",
  "checking",
]);
defineEmits(["check", "show"]);
</script>
<template>
  <h2>关于</h2>
  <section class="about-panel">
    <div class="spread">
      <details>
        <summary>
          <BookOpen /> Praxis
          <small
            >v{{ release
            }}{{ online && online !== release ? " → v" + online : "" }}</small
          >
        </summary>
        <p>当前版本 {{ release }}（{{ version }}）</p>
        <small v-if="latest">线上提交 {{ latest }}</small
        ><small v-if="checked"> · 上次检查 {{ checked }}</small>
      </details>
      <button v-if="available" class="solid" @click="$emit('show')">
        查看更新</button
      ><button v-else :disabled="checking" @click="$emit('check')">
        {{ checking ? "检查中…" : "检查更新" }}
      </button>
    </div>
    <small v-if="status && !available">{{ status }}</small>
  </section>
</template>
