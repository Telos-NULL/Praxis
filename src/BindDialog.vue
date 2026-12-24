<script setup>
import { onMounted, ref } from "vue";
defineProps(["info", "board", "count", "pending"]);
defineEmits(["accept", "cancel"]);
const dialog = ref(),
  risk = ref(false);
onMounted(() => dialog.value.showModal());
</script>
<template>
  <dialog
    ref="dialog"
    class="bind-dialog"
    aria-label="确认绑定"
    @cancel.prevent="$emit('cancel')"
  >
    <h2>确认绑定</h2>
    <strong>{{ info.repo }}</strong>
    <p>
      {{ info.public ? "公共" : "私有" }}仓库 · {{ info.branch }} 分支 ·
      {{ info.hasData ? "已有学习数据" : "首次初始化" }}
    </p>
    <p v-if="info.create">
      {{
        info.source ? "将从 " + info.source + " 创建" : "将初始化空仓库并创建"
      }}
      {{ info.branch }} 分支。
    </p>
    <p>
      本机 {{ count }} 个题库与云端记录将合并并同步。<span v-if="pending"
        >待上传 {{ pending }} 条。</span
      >
    </p>
    <p v-if="board && !info.public" :class="{ bad: info.hasReadme }">
      {{
        info.hasReadme
          ? "原有 README.md 将被整份替换为学习看板。"
          : "将自动生成学习看板（README.md）。"
      }}
    </p>
    <label v-if="info.public" class="bad"
      ><input
        type="checkbox"
        v-model="risk"
      />我了解任何人都能看到题库、参考答案、收藏和作答记录，同意公开。</label
    >
    <div class="row">
      <button @click="$emit('cancel')">取消</button
      ><button
        class="solid"
        :disabled="info.public && !risk"
        @click="$emit('accept')"
      >
        确认绑定并同步
      </button>
    </div>
  </dialog>
</template>
