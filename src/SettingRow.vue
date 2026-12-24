<script setup>
import { ChevronRight } from "@lucide/vue";
defineProps(["icon"]);
</script>
<template>
  <button class="setting-row">
    <component :is="icon" /><slot /><ChevronRight />
  </button>
</template>
