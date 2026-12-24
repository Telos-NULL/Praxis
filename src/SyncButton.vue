<script setup>
import { ref, onBeforeUnmount } from "vue";
import {
  Cloud,
  CloudOff,
  RefreshCw,
  ArrowUp,
  LockKeyhole,
  KeyRound,
} from "@lucide/vue";
defineProps(["state", "label", "summary", "animate"]);
const emit = defineEmits(["activate", "inspect"]);
const hint = ref(false);
let timer,
  held = false;
function stop() {
  clearTimeout(timer);
}
function press(e) {
  if (e.pointerType === "mouse" || !e.isPrimary) return;
  stop();
  held = false;
  timer = setTimeout(() => {
    held = true;
    emit("inspect");
  }, 500);
}
function click(e) {
  if (!held || e.detail === 0) emit("activate");
  held = false;
}
onBeforeUnmount(stop);
</script>
<template>
  <button
    class="cloud"
    :class="{ motion: animate }"
    :data-state="state"
    :aria-label="label + '，' + summary"
    :aria-busy="state === 'busy'"
    @click="click"
    @pointerdown="press"
    @pointercancel="stop"
    @pointerleave="stop"
    @pointerup="stop"
    @contextmenu.prevent
    @keydown.esc="hint = false"
    @focus="hint = true"
    @blur="hint = false"
    @mouseenter="hint = true"
    @mouseleave="hint = false"
  >
    <component
      :is="state === 'offline' ? CloudOff : Cloud"
      class="outline-cloud"
    />
    <span
      v-if="!['empty', 'offline'].includes(state)"
      class="mark"
      :key="state"
    >
      <svg
        v-if="state === 'ok'"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="3"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M4 12 L9 17 L20 6" />
      </svg>
      <component
        v-else-if="state !== 'error'"
        :is="
          {
            busy: RefreshCw,
            pending: ArrowUp,
            locked: LockKeyhole,
            auth: KeyRound,
          }[state]
        "
        :stroke-width="3"
      />
      <b v-else>!</b></span
    >
    <span v-if="hint" class="cloud-tip">{{ label }}<br />{{ summary }}</span>
  </button>
</template>
<style scoped>
.cloud {
  position: relative;
  width: 44px;
  height: 44px;
  padding: 0;
  justify-content: center;
  color: var(--muted);
  transition:
    color 0.2s,
    transform 0.12s;
  user-select: none;
  -webkit-touch-callout: none;
}
.cloud:active {
  transform: scale(0.93);
}
.cloud .outline-cloud {
  width: 25px;
  height: 25px;
}
.mark {
  position: absolute;
  bottom: 7px;
  right: 6px;
  background: var(--panel);
  border-radius: 50%;
  display: grid;
  place-items: center;
  width: 15px;
  height: 15px;
  font-size: 15px;
  line-height: 1;
}
.mark svg {
  width: 13px;
  height: 13px;
}
[data-state="ok"] {
  color: light-dark(#0f766e, #5eead4);
}
[data-state="busy"] {
  color: light-dark(#2563eb, #60a5fa);
}
[data-state="pending"],
[data-state="locked"] {
  color: light-dark(#aa6200, #fbbf24);
}
[data-state="error"] {
  color: light-dark(#b91c1c, #f87171);
}
.cloud-tip {
  position: absolute;
  top: 100%;
  right: -32px;
  z-index: 10;
  white-space: nowrap;
  font-size: 13px;
  line-height: 1.7;
  padding: 9px 14px;
  border-radius: 12px;
  background: var(--panel);
  color: var(--ink);
  border: 1px solid var(--line);
  box-shadow: 0 6px 22px #0002;
  pointer-events: none;
}
@media (hover: none) {
  .cloud-tip {
    display: none;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .motion[data-state="busy"] .mark {
    animation: spinCloud 1s linear infinite;
  }
  .motion[data-state="pending"] .mark {
    animation: floatCloud 1.8s ease 3;
  }
  .motion[data-state="ok"] .mark :deep(path) {
    stroke-dasharray: 30;
    animation: drawCloud 0.35s;
  }
  .motion[data-state="error"] .mark {
    animation: shakeCloud 0.3s;
  }
}
@keyframes spinCloud {
  to {
    transform: rotate(360deg);
  }
}
@keyframes floatCloud {
  50% {
    transform: translateY(-3px);
  }
}
@keyframes drawCloud {
  from {
    stroke-dashoffset: 30;
  }
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes shakeCloud {
  25%,
  75% {
    transform: translateX(-2px);
  }
  50% {
    transform: translateX(2px);
  }
}
</style>
