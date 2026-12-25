<script setup>
import { Cloud, ChevronRight } from "@lucide/vue";
defineProps([
  "bound",
  "cloudState",
  "syncLabel",
  "bindingStep",
  "recent",
  "cloudSummary",
  "syncing",
  "auto",
  "conflict",
  "settingsOpen",
  "boardStatus",
  "blocked",
]);
defineEmits(["auto", "tap", "toggle", "transfer"]);
</script>
<template>
  <section id="cloud">
    <div class="spread">
      <h3><Cloud />云端同步</h3>
      <small :class="{ bad: cloudState === 'error' }">{{ syncLabel }}</small>
    </div>
    <template v-if="bound">
      <div class="spread cloud-row">
        <div>
          <a :href="bound.repo" target="_blank" rel="noopener noreferrer"
            >{{ bound.repo.includes("github.com/") ? "GitHub" : "Gitee" }} ·
            {{ bound.repo.split("/").pop() }}</a
          >
          <p>
            {{
              cloudState === "busy"
                ? bindingStep
                : cloudState === "ok"
                  ? recent
                  : cloudSummary
            }}
          </p>
        </div>
        <label class="auto-switch"
          >自动同步<input
            type="checkbox"
            :disabled="!!syncing"
            :checked="auto"
            @change="$emit('auto', $event)"
        /></label>
      </div>
      <p v-if="conflict" class="bad">{{ conflict }}</p>
      <small v-if="!settingsOpen && boardStatus?.includes('待重试')"
        >同步完成，仓库首页更新待重试</small
      >
      <button
        v-if="['auth', 'locked', 'error'].includes(cloudState)"
        class="outline"
        @click="$emit('tap')"
      >
        {{
          cloudState === "locked"
            ? "解锁"
            : cloudState === "auth"
              ? "重新授权"
              : blocked
                ? "检查设置"
                : "重试"
        }}
      </button>
    </template>
    <p v-else-if="!settingsOpen">在多台设备间同步题库和学习进度。</p>

    <button
      :class="['sync-toggle', bound || settingsOpen ? 'spread' : 'solid']"
      :aria-label="
        bound ? '同步设置' : settingsOpen ? '收起配置' : '绑定个人仓库'
      "
      :aria-expanded="settingsOpen"
      @click="$emit('toggle')"
    >
      {{ bound ? "同步设置" : settingsOpen ? "收起配置" : "绑定个人仓库"
      }}<ChevronRight />
    </button>
    <button
      v-if="!bound && !settingsOpen"
      class="import-ticket"
      @click="$emit('transfer')"
    >
      导入转移密令
    </button>
    <slot />
  </section>
</template>
