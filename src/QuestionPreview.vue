<script setup>
import QuestionType from "./QuestionType.vue";
import Rich from "./Rich.vue";
import { ABC } from "./book.js";
defineProps({ q: Object, compact: Boolean });
</script>
<template>
  <div class="preview-question" :class="{ 'question-card': !compact }">
    <div v-if="!compact" class="row">
      <QuestionType :kind="q.k" /><small>{{ q.n }} · {{ q.c }}</small>
    </div>
    <h2 class="stem"><Rich :text="q.t" /></h2>
    <div class="option" v-for="(o, i) in q.o" :key="i">
      <b>{{ ABC[i] }}</b><span class="option-copy"><Rich :text="o" /></span>
    </div>
    <aside>
      参考答案　<Rich :text="q.k === 2 ? q.o[ABC.indexOf(q.a)] : q.a" /><Rich
        :text="q.ax"
      />
      <p v-if="q.x"><Rich :text="q.x" /></p>
    </aside>
  </div>
</template>
<style scoped>
.preview-question {
  overflow-wrap: anywhere;
  min-width: 0;
  margin-bottom: 16px;
}
.option {
  cursor: default;
  display: flex;
  gap: 10px;
  border-radius: 12px;
}
aside {
  margin-top: 16px;
  border-top: 1px solid var(--line);
  padding-top: 14px;
  white-space: pre-wrap;
}
</style>
