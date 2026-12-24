<script setup>
const checked = defineModel();
</script>
<template>
  <label class="auto-switch option-switch"
    ><slot /><input type="checkbox" role="switch" v-model="checked"
  /></label>
</template>
