<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from "vue";
import { getImage } from "./media.js";
const props = defineProps(["list", "initial"]),
  emit = defineEmits(["close"]),
  idx = ref(props.initial),
  dialog = ref(),
  src = ref(""),
  error = ref(""),
  scale = ref(1),
  x = ref(0),
  y = ref(0);
let pointers = new Map(),
  distance,
  lastTap = 0,
  start,
  seq = 0;
function reset() {
  scale.value = 1;
  x.value = y.value = 0;
}
function size(n) {
  scale.value = Math.max(1, Math.min(8, n));
  if (scale.value === 1) reset();
}
function gap() {
  const [a, b] = pointers.values();
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}
function down(e) {
  e.currentTarget.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
  start = pointers.size === 1 ? e : null;
  if (pointers.size === 2) distance = gap();
}
function move(e) {
  const old = pointers.get(e.pointerId);
  if (!old) return;
  pointers.set(e.pointerId, e);
  if (pointers.size === 2) {
    const d = gap();
    size((scale.value * d) / (distance || 1));
    distance = d;
  } else if (scale.value > 1) {
    x.value += e.clientX - old.clientX;
    y.value += e.clientY - old.clientY;
  }
}
function shift(d) {
  idx.value = (idx.value + d + props.list.length) % props.list.length;
}
function up(e) {
  pointers.delete(e.pointerId);
  if (!start) return;
  const dx = e.clientX - start.clientX;
  if (scale.value === 1 && Math.abs(dx) > 60) shift(dx < 0 ? 1 : -1);
  else if (Math.abs(dx) < 8) {
    if (Date.now() - lastTap < 320) size(scale.value === 1 ? 2.5 : 1);
    lastTap = Date.now();
  }
  start = null;
}
watch(
  idx,
  async (i) => {
    reset();
    const n = ++seq;
    URL.revokeObjectURL(src.value);
    src.value = error.value = "";
    try {
      const b = await getImage(props.list[i]);
      if (n === seq) src.value = URL.createObjectURL(b);
    } catch (e) {
      error.value = e.message;
    }
  },
  { immediate: true },
);
onMounted(() => dialog.value.showModal());
onBeforeUnmount(() => {
  seq++;
  URL.revokeObjectURL(src.value);
});
</script>
<template>
  <dialog ref="dialog" class="viewer" @cancel.prevent="emit('close')">
    <div
      class="screen"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="pointers.clear()"
      @wheel.prevent="size(scale * (1 - $event.deltaY * 0.001))"
    >
      <img
        v-if="src"
        :src="src"
        :style="{
          transform: 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')',
        }"
      /><span v-else>{{ error || "加载中" }}</span>
    </div>
    <div class="spread">
      <button v-if="list.length > 1" @click="shift(-1)">上一张</button
      ><button @click="reset">{{ Math.round(scale * 100) }}%</button
      ><button v-if="list.length > 1" @click="shift(1)">下一张</button
      ><button @click="emit('close')">关闭</button>
    </div>
  </dialog>
</template>
<style scoped>
dialog.viewer {
  margin: 0;
  inset: 0;
  background: #0b1215f7;
  color: white;
  width: 100vw;
  height: 100dvh;
  max-height: none;
  max-width: none;
  border: 0;
  padding: 10px;
  overflow: hidden;
}
.screen {
  height: calc(100% - 72px);
  display: grid;
  place-items: center;
  touch-action: none;
  overflow: hidden;
}
.screen img {
  max-width: 100%;
  max-height: calc(100dvh - 100px);
  background: white;
  pointer-events: none;
}
.viewer button {
  color: white;
  background: #244d47;
}
</style>
