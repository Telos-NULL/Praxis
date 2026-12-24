<script setup>
import { computed, ref, inject, nextTick, onBeforeUnmount, useId } from "vue";
import {
  BookOpen,
  ChevronDown,
  X,
  Layers,
  History,
  FolderInput,
  ListFilter,
} from "@lucide/vue";
import QuestionType from "./QuestionType.vue";
import { prefs } from "./theme.js";
const props = defineProps({
  title: String,
  bank: Boolean,
  questionTypes: Boolean,
  items: Array,
  modelValue: [String, Number],
});
const emit = defineEmits(["update:modelValue"]);
const openMenu = inject("openMenu"),
  id = useId(),
  trigger = ref(),
  panel = ref(),
  list = ref(),
  search = ref(),
  opened = ref(false),
  query = ref(""),
  cursor = ref(0);
const current = computed(() =>
  props.items.find((x) => x.value === props.modelValue),
);
const fixed = computed(
  () => props.title === "切换题库" && props.items.length === 1,
);
const visible = computed(() =>
  props.items.filter((x) =>
    [x.label, x.short]
      .join(" ")
      .toLowerCase()
      .includes(query.value.trim().toLowerCase()),
  ),
);
const icon = computed(() =>
  props.bank
    ? BookOpen
    : { 章节: Layers, 历史版本: History, 导入方式: FolderInput }[props.title] ||
      ListFilter,
);
const mobile = matchMedia("(max-width: 700px)");
let closing = false,
  choice,
  startY,
  disposed = false;
function place() {
  const el = panel.value;
  if (!el || !el.open) return;
  el.style.cssText = "";
  if (mobile.matches) return;
  const r = trigger.value.getBoundingClientRect(),
    below = innerHeight - r.bottom - 16,
    above = r.top - 16;
  el.style.width =
    Math.min(innerWidth - 24, Math.max(r.width, props.bank ? 352 : 300)) + "px";
  const up = below < Math.min(el.scrollHeight, 370) && above > below;
  el.style.maxHeight = Math.max(120, Math.min(420, up ? above : below)) + "px";
  el.style.left =
    Math.max(
      12,
      Math.min(
        props.title === "切换题库" ? r.right - el.offsetWidth : r.left,
        innerWidth - el.offsetWidth - 12,
      ),
    ) + "px";
  if (up) el.style.bottom = innerHeight - r.top + 8 + "px";
  else el.style.top = r.bottom + 8 + "px";
}
function highlight(i) {
  cursor.value = Math.max(0, Math.min(i, visible.value.length - 1));
  nextTick(() =>
    list.value?.children[cursor.value]?.scrollIntoView({ block: "nearest" }),
  );
}
function animate(out) {
  if (
    !prefs.value.themeAnimation ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const end = { opacity: 1, transform: "none" },
    start = {
      opacity: 0,
      transform: mobile.matches
        ? "translateY(100%)"
        : "translateY(-5px) scale(.985)",
    };
  return panel.value?.animate(out ? [end, start] : [start, end], {
    duration: out ? 140 : 180,
    easing: "ease-out",
    fill: "forwards",
  });
}
async function show() {
  if (opened.value || fixed.value || !openMenu(dismiss)) return;
  choice = undefined;
  query.value = "";
  opened.value = true;
  await nextTick();
  if (!panel.value) return;
  panel.value.showModal();
  place();
  window.addEventListener("resize", place);
  highlight(visible.value.indexOf(current.value));
  ((!mobile.matches && search.value) || list.value).focus({
    preventScroll: true,
  });
  animate(false);
}
function close(item) {
  if (closing || !opened.value) return;
  choice = item;
  closing = true;
  window.history.back();
}
async function dismiss() {
  closing = true;
  window.removeEventListener("resize", place);
  await animate(true)?.finished.catch(() => {});
  panel.value?.close();
  opened.value = false;
  closing = false;
  if (!disposed) {
    trigger.value?.focus({ preventScroll: true });
    if (choice && choice.value !== props.modelValue)
      emit("update:modelValue", choice.value);
  }
}
onBeforeUnmount(() => {
  disposed = true;
  window.removeEventListener("resize", place);
  if (opened.value && !closing) close();
});
function key(e) {
  if (e.key === "ArrowDown" || e.key === "ArrowUp")
    highlight(cursor.value + (e.key === "ArrowDown" ? 1 : -1));
  else if (e.key === "Enter" || (e.key === " " && e.target === list.value)) {
    if (visible.value[cursor.value]) close(visible.value[cursor.value]);
  } else if (e.target === list.value && ["Home", "End"].includes(e.key))
    highlight(e.key === "Home" ? 0 : visible.value.length - 1);
  else return;
  e.preventDefault();
}
function drag(e) {
  startY = e.clientY;
  e.currentTarget.setPointerCapture(e.pointerId);
}
function release(e) {
  if (startY != null && e.clientY - startY > 65) close();
  startY = null;
}
function outside(e) {
  if (e.target !== panel.value) return;
  const r = panel.value.getBoundingClientRect();
  if (
    e.clientX < r.left ||
    e.clientX > r.right ||
    e.clientY < r.top ||
    e.clientY > r.bottom
  )
    close();
}
</script>
<template>
  <div class="picker" :class="{ motion: prefs.themeAnimation }">
    <component
      :is="fixed ? 'span' : 'button'"
      ref="trigger"
      class="trigger"
      :title="current?.label || title"
      :aria-label="title + ' ' + (current?.label || '')"
      :aria-haspopup="fixed ? undefined : 'dialog'"
      :aria-expanded="fixed ? undefined : opened"
      @click="show"
      @keydown.down.prevent="show"
      @keydown.up.prevent="show"
    >
      <component :is="icon" class="symbol" />
      <QuestionType
        v-if="questionTypes && Number.isInteger(current?.value)"
        :kind="current.value"
      />
      <span v-else :key="current?.value">{{
        current?.short || current?.label || title
      }}</span>
      <ChevronDown v-if="!fixed" class="chevron" />
    </component>
    <dialog
      v-if="opened"
      class="picker-panel"
      ref="panel"
      :aria-label="title"
      @click="outside"
      @cancel.prevent="close()"
      @keydown="key"
    >
      <div
        class="handle"
        @pointerdown="drag"
        @pointerup="release"
        @pointercancel="startY = null"
      ></div>
      <div class="heading">
        <b
          @pointerdown="mobile.matches && drag($event)"
          @pointerup="release"
          @pointercancel="startY = null"
          >{{ title }}</b><button aria-label="关闭选择面板" @click="close()">
          <X />
        </button>
      </div>
      <input
        v-if="bank && items.length >= 6"
        ref="search"
        v-model="query"
        placeholder="搜索题库"
        aria-label="搜索题库"
        @input="highlight(0)"
        :aria-controls="id"
        :aria-activedescendant="visible.length ? id + '-' + cursor : undefined"
        role="combobox"
        aria-expanded="true"
      />
      <div
        ref="list"
        :id="id"
        class="choices"
        role="listbox"
        tabindex="0"
        :aria-label="title"
        :aria-activedescendant="visible.length ? id + '-' + cursor : undefined"
      >
        <div
          v-for="(item, i) in visible"
          :key="item.value"
          :id="id + '-' + i"
          role="option"
          :aria-selected="item.value === modelValue"
          :class="{ hot: i === cursor, danger: item.danger }"
          @pointermove="cursor = i"
          @click="close(item)"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path v-if="modelValue === item.value" d="M4 12 L9 17 L20 6" />
          </svg>
          <div class="copy">
            <QuestionType
              v-if="questionTypes && Number.isInteger(item.value)"
              :kind="item.value"
            />
            <template v-else>{{ item.label }}</template><small
              v-if="item.description"
              >{{ item.description }}</small
            >
          </div>
          <small v-if="item.count != null">{{ item.count }} 题</small>
        </div>
      </div>
      <p v-if="!visible.length">没有匹配的题库</p>
    </dialog>
  </div>
</template>
<style scoped>
.picker {
  min-width: 0;
  max-width: min(100%, 320px);
}
.subject {
  max-width: 48%;
}
.trigger {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 9px 13px;
  max-width: 100%;
  min-height: 44px;
  border: 1px solid var(--line);
  border-radius: 12px;
  color: var(--ink);
  background: var(--panel);
  font-weight: 600;
}
.trigger span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.trigger .symbol,
.trigger[aria-expanded="true"] {
  color: var(--green);
}
span.trigger {
  background: var(--soft);
  border-color: transparent;
}
button.trigger:hover,
.trigger[aria-expanded="true"] {
  border-color: var(--green);
  background: var(--soft);
}
.chevron {
  width: 16px;
  color: var(--muted);
}
[aria-expanded="true"] .chevron {
  transform: rotate(180deg);
}
dialog.picker-panel[open] {
  display: flex;
  flex-direction: column;
  inset: auto;
  max-width: calc(100vw - 24px);
  padding: 8px;
  gap: 4px;
  border-radius: 16px;
  box-shadow: 0 10px 36px #041e2130;
  animation: none;
  overflow: hidden;
}
.picker-panel::backdrop {
  background: transparent;
  backdrop-filter: none;
}
.heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  color: var(--muted);
  font-size: 14px;
}
.heading b {
  flex: 1;
  touch-action: none;
}
.heading button {
  padding: 7px;
}
.heading svg {
  width: 16px;
  height: 16px;
}
.choices {
  overflow: auto;
  overscroll-behavior: contain;
  min-height: 0;
  scrollbar-width: thin;
  outline: none;
}
.choices:focus-visible .hot {
  outline: 1px solid var(--green);
  outline-offset: -2px;
}
[role="option"] {
  display: flex;
  align-items: center;
  gap: 9px;
  border-radius: 10px;
  min-height: 44px;
  padding: 10px;
  cursor: pointer;
  margin: 2px 0;
}
.hot {
  background: color-mix(in srgb, var(--soft) 62%, transparent);
}
[aria-selected="true"] {
  background: var(--soft);
  color: var(--green);
  font-weight: 600;
}
.copy {
  flex: 1;
  overflow-wrap: anywhere;
  line-height: 1.45;
}
.copy small {
  display: block;
  margin-top: 3px;
}
[role="option"] > small {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  font-size: 13px;
}
.danger {
  color: light-dark(#b42325, #ffaba5);
}
.picker-panel p {
  text-align: center;
}
@media (prefers-reduced-motion: no-preference) {
  .motion .chevron {
    transition: transform 0.18s;
  }
  .motion [role="option"] {
    transition: background 0.12s;
  }
  .motion .trigger span {
    animation: fadeText 0.15s;
  }
  .motion path {
    stroke-dasharray: 30;
    animation: tick 0.22s;
  }
}
@keyframes tick {
  from {
    stroke-dashoffset: 30;
  }
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes fadeText {
  from {
    opacity: 0.45;
  }
}
@media (max-width: 700px) {
  .subject {
    max-width: 100%;
  }
  dialog.picker-panel[open] {
    inset: auto 0 0;
    width: 100%;
    max-width: 100%;
    max-height: 78dvh;
    border-radius: 22px 22px 0 0;
    padding: 0 12px calc(15px + env(safe-area-inset-bottom));
  }
  .picker-panel::backdrop {
    background: #04171880;
    backdrop-filter: blur(2px);
  }
  .handle {
    touch-action: none;
    padding: 12px;
    flex: none;
  }
  .handle:before {
    content: "";
    display: block;
    margin: auto;
    border-radius: 8px;
    width: 42px;
    height: 4px;
    background: var(--line);
  }
  .heading {
    font-size: 17px;
    color: var(--ink);
  }
  .heading button {
    width: 44px;
    height: 44px;
    justify-content: center;
  }
  [role="option"] {
    min-height: 52px;
  }
  .picker-panel input {
    font-size: 16px;
  }
}
</style>
