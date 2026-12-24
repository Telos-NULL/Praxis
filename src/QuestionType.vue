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
  color: light-dark(#175799, #a6d5ff);
  background: light-dark(#e6f1ff, #193e5e);
}
[data-kind="1"] {
  color: light-dark(#984000, #ffca82);
  background: light-dark(#ffebce, #543519);
}
[data-kind="2"] {
  color: light-dark(#6036a0, #d6bdff);
  background: light-dark(#f0e9ff, #3f3259);
}
[data-kind="3"] {
  color: light-dark(#086553, #89ead1);
  background: light-dark(#ddf5ee, #17483f);
}
[data-kind="4"] {
  color: light-dark(#99305a, #ffc2df);
  background: light-dark(#fce7f1, #552d43);
}
</style>
