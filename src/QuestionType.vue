<script setup>
import { kinds } from "./book.js";
defineProps(["kind"]);
</script>
<template>
  <span class="kind-label" :data-kind="kind">{{ kinds[kind] }}</span>
</template>
<style scoped>
.kind-label {
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  font-weight: 750;
  font-size: 14px;
  line-height: 1.55;
  padding: 4px 10px;
  border-radius: 8px;
  letter-spacing: 0.03em;
  flex-shrink: 0;
  vertical-align: middle;
  border: 1px solid color-mix(in srgb, currentColor 22%, transparent);
}
[data-kind="0"] {
  color: #175799;
  background-color: #dbeafe;
}
.dark [data-kind="0"] {
  color: #a6d5ff;
  background-color: #193e5e;
}
[data-kind="1"] {
  color: #984000;
  background-color: #ffedd5;
}
.dark [data-kind="1"] {
  color: #ffca82;
  background-color: #543519;
}
[data-kind="2"] {
  color: #6036a0;
  background-color: #ede9fe;
}
.dark [data-kind="2"] {
  color: #d6bdff;
  background-color: #3f3259;
}
[data-kind="3"] {
  color: #086553;
  background-color: #ccfbf1;
}
.dark [data-kind="3"] {
  color: #89ead1;
  background-color: #17483f;
}
[data-kind="4"] {
  color: #99305a;
  background-color: #fce7f3;
}
.dark [data-kind="4"] {
  color: #ffc2df;
  background-color: #552d43;
}
</style>
