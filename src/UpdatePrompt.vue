<script setup>
import { ref, onMounted, onUnmounted } from "vue";
import { RefreshCw, X } from "@lucide/vue";
defineProps(["latest"]);
const emit = defineEmits(["later", "upgrade"]);
const dialog = ref(null),
  small = matchMedia("(max-width:820px)");
let pushed = false;
function dismiss() {
  emit("later");
}
function pop() {
  pushed = false;
  dismiss();
}
function layout() {
  const el = dialog.value;
  el.close();
  if (small.matches) {
    el.showModal();
    if (!pushed) {
      history.pushState({ praxisUpdate: true }, "");
      pushed = true;
    }
  } else el.show();
}
onMounted(() => {
  small.addEventListener("change", layout);
  window.addEventListener("popstate", pop);
  layout();
});
onUnmounted(() => {
  small.removeEventListener("change", layout);
  window.removeEventListener("popstate", pop);
  if (pushed && history.state?.praxisUpdate) history.back();
});
</script>
<template>
  <dialog
    ref="dialog"
    aria-label="版本更新"
    @cancel.prevent="dismiss"
    @click.self="dismiss"
  >
    <div class="update-box">
      <div class="spread">
        <b class="row"><RefreshCw /> 发现新版本</b
        ><button aria-label="关闭" @click="dismiss"><X /></button>
      </div>
      <p>
        Praxis {{ latest }} 已准备就绪。立即更新将刷新页面，保留本版学习记录。
      </p>
      <div class="row">
        <button @click="dismiss">稍后更新</button
        ><button class="solid" @click="emit('upgrade')">立即更新</button>
      </div>
    </div>
  </dialog>
</template>
