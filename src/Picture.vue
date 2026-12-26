<script setup>
import { ref, watch, inject } from "vue";
import { activeImages, getImage } from "./media.js";
const p = defineProps({ hash: String, small: Boolean }),
  el = ref(),
  url = ref(""),
  failed = ref(false),
  zoom = inject("zoom", null);
let observer,
  generation = 0;
async function load() {
  const token = ++generation;
  failed.value = false;
  try {
    const b = await getImage(p.hash);
    if (token !== generation) return;
    let img = b;
    if (p.small && b.size > 30000) {
      const bitmap = await createImageBitmap(b),
        scale = Math.min(1, 260 / Math.max(bitmap.width, bitmap.height));
      const c = new OffscreenCanvas(
        Math.max(1, Math.round(bitmap.width * scale)),
        Math.max(1, Math.round(bitmap.height * scale)),
      );
      c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
      bitmap.close();
      img = await c.convertToBlob({ type: "image/webp" });
    }
    if (token === generation) url.value = URL.createObjectURL(img);
  } catch (e) {
    if (token === generation) failed.value = e.message || "无法读取图片";
  }
}
watch(
  () => el.value && p.hash,
  (hash, _, cleanup) => {
    if (!hash) return;
    activeImages.set(hash, (activeImages.get(hash) || 0) + 1);
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          load();
        }
      },
      { rootMargin: "250px" },
    );
    observer.observe(el.value);
    cleanup(() => {
      generation++;
      observer.disconnect();
      URL.revokeObjectURL(url.value);
      url.value = "";
      failed.value = false;
      const count = activeImages.get(hash) - 1;
      if (count) activeImages.set(hash, count);
      else activeImages.delete(hash);
    });
  },
  { flush: "post", immediate: false },
);
</script>
<template>
  <span
    ref="el"
    class="picture"
    :class="{ thumb: small }"
    role="button"
    tabindex="0"
    @keydown.enter.stop.prevent="failed ? load() : zoom?.(hash)"
    @click.stop.prevent="failed ? load() : zoom?.(hash)"
    ><img v-if="url" :src="url" alt="查看原图" /><small v-else>{{
      failed ? failed + "，点击重试" : "加载图片…"
    }}</small></span
  >
</template>
<style scoped>
.picture {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 72px;
  max-width: 100%;
  margin: 8px 0;
  cursor: zoom-in;
}
.picture img {
  background: white;
  display: block;
  max-height: 52vh;
  max-width: 100%;
  object-fit: contain;
  border-radius: 10px;
}
.thumb {
  display: inline-flex;
  min-height: 38px;
  vertical-align: middle;
  margin: 0 6px;
}
.thumb img {
  max-width: 85px;
  max-height: 54px;
}
</style>
