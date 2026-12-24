<script setup>
import { Download, History, ArrowLeftRight, Layers } from "@lucide/vue";
import SettingRow from "./SettingRow.vue";
import { spaces, switchSpace } from "./sync/session.js";
import { spaceName } from "./data.js";
defineProps(["bound", "syncing"]);
defineEmits(["backup", "restore", "transfer"]);
</script>
<template>
  <h2>数据管理</h2>
  <section class="data-panel">
    <SettingRow
      :icon="Download"
      @click="$emit('backup')"
      title="包含所有题库和学习记录，不含令牌"
      >导出完整备份</SettingRow
    >
    <SettingRow :icon="History" @click="$refs.file.click()"
      >恢复本地备份</SettingRow
    ><input
      hidden
      ref="file"
      type="file"
      accept=".gz"
      @change="$emit('restore', $event)"
    />
    <SettingRow
      v-if="bound"
      :icon="ArrowLeftRight"
      :disabled="!!syncing"
      @click="$emit('transfer')"
      >仓库转移</SettingRow
    >
    <details class="manage">
      <summary><Layers />本地空间管理</summary>
      <p>
        使用新仓库的数据时可新建隔离空间，原空间仍保留在此设备。切换将重新加载页面。
      </p>
      <button
        v-for="(n, i) in spaces()"
        :disabled="!!syncing || n === spaceName"
        @click="switchSpace(n)"
      >
        空间 {{ i + 1 }}{{ n === spaceName ? "（当前）" : "" }}
      </button>
      <button :disabled="!!syncing" @click="switchSpace()">新建独立空间</button>
    </details>
    <small>备份含全部题库和学习记录，不含访问令牌。</small>
  </section>
</template>
