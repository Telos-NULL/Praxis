<script setup>
import { ref } from "vue";
import { stats, trim, setLimit, pinBank } from "./media.js";
import { database, spaceName } from "./data.js";
import SelectMenu from "./SelectMenu.vue";
defineProps(["banks"]);
const data = ref(),
  status = ref(""),
  controller = ref(null),
  custom = ref(300);
const mb = (b) => (b / 1048576).toFixed(1) + " MB";
async function refresh() {
  const s = await stats();
  const db = await database;
  const totals = await db.get("settings", "objectTotals");
  s.count = await db.count("events");
  s.bytes = totals?.bytes;
  data.value = s;
}
async function change(value) {
  if (value === "custom") {
    const n = Number(prompt("缓存上限（MB）", custom.value));
    if (!Number.isFinite(n) || n < 1 || n > 100000) return;
    custom.value = n;
    value = n;
  }
  await setLimit(value);
  await refresh();
}
async function clear() {
  const removed = await trim(true);
  if ("caches" in window)
    for (const name of await caches.keys())
      if (
        name ===
        "praxis-banks-" +
          new URL(import.meta.env.BASE_URL + "banks/", location.origin).pathname
      )
        await caches.delete(name);
  await refresh();
  status.value = "已释放图片 " + mb(removed) + "，已清理公共题库下载缓存";
}
async function offline(bank, on) {
  const ac = new AbortController();
  controller.value = ac;
  try {
    await pinBank(
      bank,
      on,
      ac.signal,
      (i, n) => (status.value = "下载图片 " + i + "/" + n),
    );
    status.value = on ? "图片已可离线使用" : "已取消离线保留";
  } catch (e) {
    status.value = ac.signal.aborted ? "下载已暂停，点击下载继续" : e.message;
  } finally {
    controller.value = null;
    await refresh();
  }
}
function count(b) {
  const list = new Set(b.media);
  return data.value.entries.filter(
    (m) =>
      m.id.startsWith(spaceName + "/") &&
      m.pins?.includes(b.b) &&
      list.has(m.id.split("/")[1]),
  ).length;
}
</script>
<template>
  <h2>设备存储</h2>
  <section>
    <details class="manage" @toggle="$event.target.open && refresh()">
      <summary>存储空间管理</summary>
      <template v-if="data"
        ><p>
          站点总占用约 {{ mb(data.quota.usage || 0) }} · 全部空间图片
          {{ mb(data.total) }}
        </p>
        <p>
          当前空间 {{ data.count }} 条记录 · 已同步数据块
          {{ data.bytes ? mb(data.bytes) : "暂无统计" }}
        </p>
        <p>
          可清理 {{ mb(data.used) }} · 离线固定 {{ mb(data.pinned) }} · 实际上限
          {{ mb(data.limit) }}
        </p>
        <progress
          :value="data.used"
          :max="Math.max(data.limit, data.used, 1)"
        />
        <p>
          容量限制仅用于可重新下载的图片。未同步内容、离线固定图片和学习进度会保留。
        </p>
        <div class="row">
          <SelectMenu
            title="图片缓存上限"
            :model-value="data.pref"
            :items="[
              { label: '自动管理', value: 0 },
              ...Array.from(
                new Set([
                  100,
                  200,
                  500,
                  1024,
                  ...(data.pref ? [data.pref] : []),
                ]),
                (v) => ({ label: v + ' MB', value: v }),
              ),
              { label: '自定义', value: 'custom' },
            ]"
            @update:model-value="change"
          /><button :disabled="!!controller" @click="clear">
            清理临时缓存
          </button>
        </div>
        <div
          v-for="{ bank: b } of banks.filter((s) => s.bank.media?.length)"
          class="spread"
        >
          <span>{{ b.meta[0] }} · {{ count(b) }} / {{ b.media.length }}</span>
          <div class="row">
            <button :disabled="!!controller" @click="offline(b, true)">
              下载全部图片</button
            ><button :disabled="!!controller" @click="offline(b, false)">
              取消离线保留
            </button>
          </div>
        </div>
        <p role="status">
          {{ status
          }}<button v-if="controller" @click="controller.abort()">
            暂停下载
          </button>
        </p></template
      >
    </details>
  </section>
</template>
