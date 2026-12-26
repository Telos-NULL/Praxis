<script setup>
import { ref, computed } from "vue";
import { imagePattern, refs, tag } from "./assets.js";
import { saveImage } from "./media.js";
import Picture from "./Picture.vue";
const p = defineProps(["title", "modelValue", "compact", "compress"]),
  emit = defineEmits(["update:modelValue", "working"]);
const field = ref(),
  file = ref(),
  err = ref(""),
  busy = ref(false);
const hashes = computed(() => refs(p.modelValue));
const display = computed(() => {
  let n = 0;
  return String(p.modelValue || "").replace(
    imagePattern,
    () => "【图" + ++n + "】",
  );
});
function change(v) {
  emit(
    "update:modelValue",
    v.replace(/【图(\d+)】/g, (m, n) =>
      hashes.value[n - 1] ? tag(hashes.value[n - 1]) : m,
    ),
  );
}
async function add(files) {
  const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
  if (!list.length || busy.value) return;
  const pos = field.value.selectionStart ?? display.value.length;
  busy.value = true;
  emit("working", 1);
  err.value = "";
  try {
    let text = "";
    for (const f of list) text += tag(await saveImage(f, p.compress));
    change(display.value.slice(0, pos) + text + display.value.slice(pos));
  } catch (e) {
    err.value = e.message;
  } finally {
    busy.value = false;
    emit("working", -1);
    if(file.value)file.value.value = "";
  }
}
function paste(e) {
  if (e.clipboardData.files.length) {
    e.preventDefault();
    add(e.clipboardData.files);
  }
}
function reorder(i, d) {
  const list = [...hashes.value];
  [list[i], list[i + d]] = [list[i + d], list[i]];
  let n = 0;
  emit(
    "update:modelValue",
    p.modelValue.replace(imagePattern, () => tag(list[n++])),
  );
}
</script>
<template>
  <div
    class="img-field"
    @dragover.prevent
    @drop.stop.prevent="add($event.dataTransfer.files)"
  >
    <div class="spread">
      <b>{{ title }}</b
      ><button type="button" :disabled="busy" @click="file.click()">
        {{ busy ? "处理中" : "添加图片" }}</button
      ><input
        type="file"
        hidden
        multiple
        ref="file"
        accept="image/png,image/jpeg,image/webp"
        @change="add(file.files)"
      />
    </div>
    <textarea
      ref="field"
      :aria-label="title"
      :rows="compact ? 1 : 3"
      :value="display"
      :readonly="title === '答案附图'"
      :disabled="busy"
      @input="change($event.target.value)"
      @paste="paste"
      placeholder="输入文字，粘贴或拖入图片"
    ></textarea>
    <div class="row" v-for="(h, i) of hashes" :key="h + i">
      <Picture :hash="h" small />图{{ i + 1
      }}<button v-if="i" @click="reorder(i, -1)">前移</button
      ><button v-if="i + 1 < hashes.length" @click="reorder(i, 1)">后移</button
      ><button @click="change(display.replace('【图' + (i + 1) + '】', ''))">
        移除
      </button>
    </div>
    <small class="bad" v-if="err">{{ err }}</small>
  </div>
</template>
<style scoped>
.img-field {
  min-width: 0;
}
.img-field button {
  color: var(--green);
  padding: 6px 9px;
  font-size: 13px;
}
.img-field textarea {
  min-height: 44px;
  display: block;
  width: 100%;
}
</style>
