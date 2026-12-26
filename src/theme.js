import { ref, watch, nextTick, onUnmounted } from "vue";
const ready = ref(true);
export const prefs = ref({
  themeMode: localStorage.getItem("Praxis:theme") || "system",
  themeAnimation: localStorage.getItem("Praxis:motion") !== "off",
});
watch(
  () => prefs.value.themeAnimation,
  (on) => localStorage.setItem("Praxis:motion", on ? "on" : "off"),
);
import { Sun, Moon, Contrast } from "@lucide/vue";

export const themes = [
  { id: "light", label: "白天", icon: Sun },
  { id: "dark", label: "夜间", icon: Moon },
  { id: "system", label: "跟随设备", icon: Contrast },
];

// The SVG viewport grows with mask-size. A single rounded rect avoids tile seams.
// Blur only its alpha, never the page. Stop increasing blur on large displays.
function rectMask(coreHeight, feather) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">
 <style>rect{
 --r:calc(50vh - ${coreHeight / 2}px);
 --pad:min(${feather / 2}px,calc(var(--r) * .24));
 x:var(--pad);y:var(--pad);
 width:calc(100vw - 2 * var(--pad));height:calc(100vh - 2 * var(--pad));
 rx:calc(var(--r) - var(--pad));ry:calc(var(--r) - var(--pad));
 filter:blur(calc(var(--pad) / 3));
 }</style><rect/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
export function useTheme() {
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const dark = ref(root.classList.contains("dark"));
  // Keep the previous controls in the old page snapshot until paint().
  const displayedMode = ref(prefs.value.themeMode);
  const hint = ref("");
  let pendingHint = "";
  function showHint() {
    if (!pendingHint) return;
    hint.value = pendingHint;
    pendingHint = "";
    hintTimer = setTimeout(() => (hint.value = ""), 1200);
  }
  let transition,
    sequence = 0,
    queued,
    hintTimer,
    fadeTimer;
  function paint(next, mode) {
    displayedMode.value = mode;
    dark.value = next;
    root.classList.toggle("dark", next);
    root.style.removeProperty("background-color");
    root.style.removeProperty("color-scheme");
    document.querySelector('meta[name="theme-color"]').content = next
      ? "#1d3033"
      : "#ffffff";
  }
  function reset() {
    sequence++;
    queued = null;
    transition?.skipTransition();
    transition = null;
    clearTimeout(fadeTimer);
    delete root.dataset.themeFx;
  }
  function render(event, initial = false) {
    if (!ready.value) return;
    const mode = prefs.value.themeMode;
    const next = mode === "system" ? system.matches : mode === "dark";
    const animate =
      !initial &&
      prefs.value.themeAnimation &&
      !reduce.matches &&
      !document.hidden;
    let origin = null;
    if (event) {
      const control = event.currentTarget;
      const circle = control.classList.contains("theme-cycle");
      const r = (
        circle ? control.querySelector("svg") || control : control
      ).getBoundingClientRect();
      origin = {
        circle,
        r,
        radius: circle
          ? r.width / 2
          : parseFloat(getComputedStyle(control).borderRadius) || 10,
      };
    }
    if (initial || event) {
      try {
        localStorage.setItem("Praxis:theme", mode);
      } catch {
        /* IndexedDB remains authoritative. */
      }
    }
    clearTimeout(hintTimer);
    hint.value = "";
    pendingHint = event
      ? mode === "system"
        ? "已跟随设备（当前" + (next ? "夜间" : "白天") + "）"
        : "已切换至" + (next ? "夜间" : "白天") + "模式"
      : "";
    if (!animate) {
      reset();
      paint(next, mode);
      showHint();
      return;
    }
    // Persist every click, but let the visible wave finish before changing direction.
    if (transition) {
      queued = { next, origin, mode };
      return;
    }
    start(next, origin, mode);
  }
  function start(next, origin, mode) {
    if (next === dark.value) {
      displayedMode.value = mode;
      showHint();
      return;
    }
    reset();
    const id = sequence;
    if (!document.startViewTransition) {
      root.dataset.themeFx = "fallback";
      void root.offsetWidth;
      paint(next, mode);
      fadeTimer = setTimeout(() => {
        reset();
        showHint();
      }, 260);
      return;
    }
    if (
      !CSS.registerProperty ||
      !CSS.supports("mask-image", "radial-gradient(black,transparent)")
    )
      origin = null;
    if (origin) {
      const { circle, r, radius } = origin;
      // Keep the corner centers fixed. Growing their radius expands the outline evenly.
      const snap = (value) =>
        Math.round(value * devicePixelRatio) / devicePixelRatio;
      const left = snap(r.left + radius),
        top = snap(r.top + radius);
      const right = circle ? left : snap(r.right - radius),
        bottom = circle ? top : snap(r.bottom - radius);
      const feather =
        innerWidth <= 600
          ? Math.min(60, Math.max(40, innerWidth * 0.12))
          : Math.min(100, Math.max(80, innerWidth * 0.07));
      if (!circle)
        root.style.setProperty("--theme-rect", rectMask(bottom - top, feather));
      // Cover the last raster row/column when the viewport ends on a fractional device pixel.
      const bleed = (size) =>
        Number.isInteger(size * devicePixelRatio) ? 0 : 1 / devicePixelRatio;
      const limit = Math.ceil(
        Math.hypot(
          Math.max(left, innerWidth - right),
          Math.max(top, innerHeight - bottom),
        ) + feather,
      );
      for (const [key, value] of Object.entries({
        left,
        top,
        right,
        bottom,
        radius,
        limit,
        feather,
        bleedX: bleed(innerWidth),
        bleedY: bleed(innerHeight),
      }))
        root.style.setProperty("--theme-" + key, value + "px");
      root.style.setProperty("--theme-time", next ? "600ms" : "550ms");
      root.dataset.themeShape = circle ? "circle" : "rect";
    }
    root.dataset.themeFx = origin ? (next ? "expand" : "shrink") : "fade";
    // A skipped transition may still invoke its callback after the next click.
    const apply = () => {
      if (sequence === id) paint(next, mode);
    };
    try {
      transition = document.startViewTransition(async () => {
        apply();
        await nextTick();
      });
      transition.ready.catch(apply);
      transition.finished.catch(apply).then(() => {
        if (sequence === id) {
          transition = null;
          delete root.dataset.themeFx;
          const pending = queued;
          queued = null;
          if (pending) start(pending.next, pending.origin, pending.mode);
          else showHint();
        }
      });
    } catch {
      apply();
      reset();
      showHint();
    }
  }
  function chooseTheme(mode, event) {
    if (mode === prefs.value.themeMode) return;
    prefs.value.themeMode = mode;
    render(event);
  }
  function cycleTheme(event) {
    const i = themes.findIndex((t) => t.id === prefs.value.themeMode);
    chooseTheme(themes[(i + 1) % themes.length].id, event);
  }
  function refresh() {
    if (
      !document.hidden &&
      prefs.value.themeMode === "system" &&
      (transition || system.matches !== dark.value)
    )
      render();
  }
  function motionChanged() {
    if (reduce.matches || !prefs.value.themeAnimation) render(null, true);
  }
  watch(ready, () => render(null, true), { flush: "sync", immediate: true });
  watch(() => prefs.value.themeAnimation, motionChanged);
  system.addEventListener("change", refresh);
  reduce.addEventListener("change", motionChanged);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pageshow", refresh);
  onUnmounted(() => {
    reset();
    clearTimeout(hintTimer);
    system.removeEventListener("change", refresh);
    reduce.removeEventListener("change", motionChanged);
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("pageshow", refresh);
  });
  return { dark, displayedMode, hint, chooseTheme, cycleTheme };
}
