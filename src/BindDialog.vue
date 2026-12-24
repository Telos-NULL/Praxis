<script setup>
import { onMounted, ref } from "vue";
defineProps(["info", "mode", "auto", "board", "count"]);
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
    <h2>绑定个人数据仓库</h2>
    <strong>{{ info.repo }}</strong>
    <p>
      {{ info.public ? "公共" : "私有" }}仓库 · {{ info.branch }} 分支 ·
      {{ info.hasData ? "已有云端数据" : "尚无 Praxis 数据" }}
    </p>
    <p>
      本机 {{ count }} 个题库与云端记录将双向合并。{{
        auto ? "下次授权后自动同步。" : "之后手动同步。"
      }}
    </p>
    <p>
      {{
        mode === "device"
          ? "此浏览器加密保存令牌，打开时自动恢复。"
          : mode === "password"
            ? "加密保存令牌，下次需本地密码解锁。"
            : "仅本次使用令牌，刷新后需重新输入。"
      }}
    </p>
    <p class="bad" v-if="board && !info.public">
      Praxis 将{{ info.hasReadme ? "整份覆盖" : "创建" }}本分支根目录
      README.md，后续更新将替换其中全部内容。请确认这是专用数据仓库。
    </p>
    <p v-else>自动更新 README 已关闭。手动更新看板会整份覆盖 README.md。</p>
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
