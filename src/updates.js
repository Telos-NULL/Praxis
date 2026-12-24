import { computed, onMounted, onUnmounted, ref } from "vue";

export function useUpdates(safe, notify) {
  const onlineRelease = ref(""),
    latest = ref(""),
    checked = ref(""),
    status = ref("尚未检查"),
    checking = ref(false),
    available = ref(false),
    dismissed = ref(false);
  const waiting = computed(
    () =>
      available.value &&
      !!onlineRelease.value &&
      !dismissed.value &&
      safe.value,
  );
  let registration,
    last = 0,
    applying = false;
  const service = navigator.serviceWorker;
  function changed() {
    if (!registration?.active) return;
    if (
      registration.waiting ||
      (registration.active.state === "activated" &&
        service.controller &&
        service.controller !== registration.active)
    )
      available.value = true;
  }
  function installing() {
    const worker = registration.installing;
    if (!worker) return;
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed" && registration.active) {
        available.value = true;
        dismissed.value = false;
      }
      if (
        worker.state === "redundant" &&
        !registration.waiting &&
        checking.value
      )
        notify("更新下载失败，请稍后重试");
    });
  }
  function controlled() {
    available.value = true;
    const reload = applying && safe.value;
    applying = false;
    if (reload) location.reload();
  }
  async function checkUpdate(manual = false) {
    if (checking.value || (!manual && Date.now() - last < 60000)) return;
    checking.value = true;
    try {
      if (!service || !import.meta.env.PROD) throw Error();
      if (manual) dismissed.value = false;
      if (!registration) {
        registration = await service.register(
          import.meta.env.BASE_URL + "sw.js",
          { updateViaCache: "none" },
        );
        if (!registration) throw Error();
        registration.addEventListener("updatefound", installing);
        installing();
      }
      changed();
      last = Date.now();
      const meta = await fetch(import.meta.env.BASE_URL + "version.json", {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!meta.ok) throw Error();
      const v = await meta.json();
      onlineRelease.value = v.release || "";
      latest.value = v.version;
      checked.value = new Date().toLocaleTimeString();
      status.value =
        latest.value === __REVISION__ ? "已是最新版本" : "新版正在准备";
      if (!registration.installing && !registration.waiting)
        await registration.update();
      changed();
      if (manual && !available.value && latest.value === __REVISION__)
        notify(
          registration.installing ? "正在下载，请稍候" : "当前已是最新版本",
        );
    } catch {
      status.value = navigator.onLine ? "检查失败，请稍后重试" : "当前离线";
      if (manual) notify("暂时无法检查更新，请检查网络或浏览器权限");
    } finally {
      checking.value = false;
    }
  }
  function upgrade() {
    if (!waiting.value || applying) return;
    if (!registration?.waiting) {
      location.reload();
      return;
    }
    applying = true;
    const worker = registration.waiting;
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated" && applying) controlled();
      if (worker.state === "redundant") applying = false;
    });
    worker.postMessage({ type: "SKIP_WAITING" });
  }
  function focus() {
    if (!document.hidden) checkUpdate();
  }
  function online() {
    last = 0;
    focus();
  }
  let timer;
  onMounted(() => {
    timer = setInterval(focus, 300000);
    window.addEventListener("online", online);
    service?.addEventListener("controllerchange", controlled);
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    checkUpdate();
  });
  onUnmounted(() => {
    clearInterval(timer);
    window.removeEventListener("online", online);
    service?.removeEventListener("controllerchange", controlled);
    registration?.removeEventListener("updatefound", installing);
    window.removeEventListener("focus", focus);
    document.removeEventListener("visibilitychange", focus);
  });
  return {
    version: __REVISION__,
    available,
    latest,
    onlineRelease,
    status,
    checked,
    show: () => (dismissed.value = false),
    checking,
    checkUpdate,
    waiting,
    later: () => (dismissed.value = true),
    upgrade,
  };
}
