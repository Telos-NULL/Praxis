<script setup>
import Picture from "./Picture.vue";
import { imagePattern, refs } from "./assets.js";
import { provide, inject } from "vue";
const p = defineProps({ text: String, small: Boolean });
const zoom = inject("zoom", null);
provide("zoom", (h) => zoom?.(h, refs(p.text)));
</script>
<template>
  <template
    v-for="(piece, i) of String(text ?? '').split(imagePattern)"
    :key="i"
    ><Picture v-if="i % 2" :key="piece" :hash="piece" :small="small" /><template
      v-else
      >{{ piece }}</template
    ></template
  >
</template>
