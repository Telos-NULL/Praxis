<script setup>
import {
  ref,
  computed,
  watch,
  onMounted,
  onBeforeUnmount,
  nextTick,
  toRaw,
} from "vue";
import QuestionPreview from "./QuestionPreview.vue";
import { database, uid } from "./data.js";
import { kinds, ABC } from "./book.js";
import { validate, exportRows } from "./import.js";
import { ids, refs, tag, imagePattern } from "./assets.js";
import QuestionType from "./QuestionType.vue";
import SelectMenu from "./SelectMenu.vue";
import Rich from "./Rich.vue";
import Picture from "./Picture.vue";
import ImageField from "./ImageField.vue";
const p = defineProps(["initial", "apply"]),
  emit = defineEmits(["close"]);
const data = ref(structuredClone(p.initial)),
  meta = computed(() => data.value.meta),
  rows = computed(() => data.value.qs),
  trash = computed(() => data.value.trash),
  edit = ref(null),
  filter = ref(""),
  group = ref(""),
  type = ref(""),
  tab = ref("题目"),
  selected = ref(new Set()),
  moveTo = ref(""),
  top = ref(0),
  container = ref(),
  working = ref(0),
  error = ref(""),
  busy = ref(false),
  compress = ref(true),
  preview = ref(false),
  dirty = ref(false);
const title = computed(() => meta.value[9] || "章节"),
  groups = computed(() => meta.value[10]),
  options = computed(() =>
    [...groups.value, "未分组"].map((value) => ({ value, label: value })),
  );
const allTypes = kinds.map((label, value) => ({ value, label }));
const filtered = computed(() =>
  (tab.value === "回收站" ? trash : rows).value.filter(
    (q) =>
      (type.value === "" || q.k === type.value) &&
      (!group.value || q.c === group.value) &&
      (!filter.value ||
        [q.n, q.t, q.c, ...q.o].join(" ").includes(filter.value)),
  ),
);
const rowHeight = ref(112),
  visible = ref(14);
watch(
  container,
  (el, _, cleanup) => {
    if (!el) return;
    el.scrollTop = top.value;
    const observer = new ResizeObserver(() => {
      const item = el.querySelector(".item");
      if (item) rowHeight.value = item.getBoundingClientRect().height || 112;
      visible.value = Math.ceil(el.clientHeight / rowHeight.value) + 5;
    });
    observer.observe(el);
    cleanup(() => observer.disconnect());
  },
  { flush: "post" },
);
const start = computed(() =>
  Math.max(0, Math.floor(top.value / rowHeight.value) - 2),
);
const list = computed(() =>
  filtered.value.slice(start.value, start.value + visible.value),
);
function shiftRow(q, d) {
  const other = filtered.value[filtered.value.indexOf(q) + d];
  if (!other) return;
  const a = rows.value.indexOf(q),
    b = rows.value.indexOf(other);
  [rows.value[a], rows.value[b]] = [other, q];
}
watch(
  () => filtered.value.length,
  () =>
    nextTick(() => {
      if (container.value) top.value = container.value.scrollTop;
    }),
);
watch(
  [tab, () => !!edit.value],
  () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document
      .querySelector("main.fx .bank-editor > section:last-of-type")
      ?.animate(
        [
          { opacity: 0.72, transform: "translateY(4px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 160, easing: "ease-out" },
      );
  },
  { flush: "post" },
);
const media = computed(() => ids(rows.value));
const slots = ["题目", ...Array.from(ABC, (x) => "选项" + x), "答案", "解析"];
const images = computed(() => {
  const out = [];
  for (const [i, q] of rows.value.entries()) {
    for (const [j, t] of exportRows([q])[0].slice(3).entries())
      for (const [index, h] of refs(t).entries()) out.push({ h, i, j, index });
  }
  for (const issue of data.value.issues || [])
    out.push({ h: issue[2], i: -1, j: 0, issue });
  return out;
});
const imgPage = ref(0),
  imageFilter = ref("全部");
const imageList = computed(() => {
  const map = new Map();
  for (const i of images.value) map.set(i.h, (map.get(i.h) || 0) + 1);
  return images.value.filter(
    (i) =>
      imageFilter.value === "全部" ||
      (imageFilter.value === "待确认" ? !!i.issue : map.get(i.h) > 1),
  );
});
watch(imageFilter, () => (imgPage.value = 0));
watch(
  () => (tab.value === "图片" ? imageList.value.length : null),
  (n) =>
    n !== null &&
    (imgPage.value = Math.min(
      imgPage.value,
      Math.max(0, Math.ceil(n / 20) - 1),
    )),
);
const picker = ref(),
  moving = ref(),
  query = ref(""),
  target = ref(),
  slot = ref(0);
const candidates = computed(() => {
  const found = [];
  for (const q of rows.value) {
    if (!query.value || [q.n, q.c, q.t].join(" ").includes(query.value))
      found.push(q);
    if (found.length === 30) break;
  }
  return found;
});
function choose(q) {
  target.value = q;
  slot.value = 0;
}
function locate(img) {
  moving.value = img;
  query.value = "";
  choose(rows.value[img.i] || rows.value[0]);
  slot.value = img.j;
  picker.value.showModal();
}
function assign() {
  const img = moving.value,
    q = target.value,
    dest = slot.value;
  if (!q) return;
  if (rows.value[img.i] === q && dest === img.j) {
    picker.value.close();
    return;
  }
  function field(q, j) {
    return j > 0 && j <= 8
      ? [q.o, j - 1]
      : [q, j === 0 ? "t" : j === 10 ? "x" : q.k === 4 ? "a" : "ax"];
  }
  if (img.i >= 0) {
    const [o, k] = field(rows.value[img.i], img.j);
    let n = 0;
    o[k] = o[k].replace(imagePattern, (m) => (n++ === img.index ? "" : m));
  } else data.value.issues.splice(data.value.issues.indexOf(img.issue), 1);
  const [o, k] = field(q, dest);
  o[k] = (o[k] || "") + tag(img.h);
  picker.value.close();
}
watch([filter, group, type, tab], () => {
  if (container.value) container.value.scrollTop = 0;
  top.value = 0;
  selected.value.clear();
});
const promptBox = ref(),
  question = ref(""),
  input = ref(null),
  yes = ref("确定"),
  no = ref("取消");
let resolveDialog;
function ask(text, value = null, ok = "确定", cancel = "取消") {
  question.value = text;
  input.value = value;
  yes.value = ok;
  no.value = cancel;
  promptBox.value.showModal();
  nextTick(() => promptBox.value.querySelector("input")?.focus());
  return new Promise((resolve) => (resolveDialog = resolve));
}
function finish(ok) {
  promptBox.value.close();
  resolveDialog(ok ? (input.value ?? true) : null);
}

let timer,
  disposed = false;
const draftKey = "editor/" + p.initial.key;
async function saveDraft() {
  clearTimeout(timer);
  if (disposed || !dirty.value) return;
  try {
    const saved = structuredClone({
      data: toRaw(data.value),
      edit: toRaw(edit.value),
    });
    saved.time = Date.now();
    await (await database).put("settings", saved, draftKey);
  } catch {
    error.value = "草稿保存失败，请检查设备存储空间";
  }
}
function changed() {
  dirty.value = true;
  clearTimeout(timer);
  timer = setTimeout(saveDraft, 650);
}
watch(data, changed, { deep: true });
watch(
  edit,
  (v, old) => {
    if ((v && v === old) || (!v && dirty.value)) changed();
  },
  { deep: true },
);
function keyboard(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    if (promptBox.value?.open || picker.value?.open) return;
    if (edit.value) accept(false);
    else submit();
  }
}
function unload(e) {
  if (dirty.value) {
    e.preventDefault();
    e.returnValue = "";
  }
}
onMounted(async () => {
  window.addEventListener("keydown", keyboard);
  window.addEventListener("beforeunload", unload);
  const last = await (await database).get("settings", draftKey);
  if (last) {
    if (!promptBox.value) return;
    if (
      await ask(
        "恢复「" +
          (last.data.meta[0] || "未命名题库") +
          "」的草稿？共 " +
          last.data.qs.length +
          " 题" +
          (last.time ? " · " + new Date(last.time).toLocaleString() : ""),
        null,
        "恢复草稿",
        "放弃草稿",
      )
    ) {
      data.value = last.data;
      edit.value = last.edit;
    } else await (await database).delete("settings", draftKey);
  }
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", keyboard);
  window.removeEventListener("beforeunload", unload);
  clearTimeout(timer);
  if (!disposed) saveDraft();
});
defineExpose({
  leave: () =>
    !busy.value &&
    !promptBox.value?.open &&
    !picker.value?.open &&
    !working.value &&
    (!dirty.value || confirm("还有未保存的内容，保留草稿并离开？")),
});
function reorderGroup(i, j) {
  reorder(groups.value, i, j);
  const rank = new Map(groups.value.map((g, n) => [g, n]));
  rows.value.sort(
    (a, b) => (rank.get(a.c) ?? Infinity) - (rank.get(b.c) ?? Infinity),
  );
}
async function addGroup() {
  const value = (await ask("输入" + title.value + "名称", ""))?.trim();
  if (!value || options.value.some((x) => x.value === value)) return;
  groups.value.push(value);
  if (edit.value) edit.value.c = value;
}
async function rename(g, remove = false) {
  const name = remove
    ? "未分组"
    : (await ask("输入新名称，输入现有名称可合并", g))?.trim();
  if (!name || name === g) return;
  const merge = options.value.some((x) => x.value === name);
  if (merge && !(await ask("将该组题目移至「" + name + "」？"))) return;
  for (const q of [...rows.value, ...trash.value]) if (q.c === g) q.c = name;
  groups.value.splice(groups.value.indexOf(g), 1, ...(merge ? [] : [name]));
  if (group.value === g) group.value = "";
}
function reorder(arr, i, j) {
  if (i < 0 || j < 0 || j >= arr.length) return;
  arr.splice(j, 0, ...arr.splice(i, 1));
}
function begin(
  q,
  copy = false,
  k = 0,
  c = group.value || groups.value[0] || "未分组",
) {
  error.value = "";
  preview.value = false;
  edit.value = q
    ? structuredClone(toRaw(q))
    : {
        id: uid(),
        k,
        c,
        t: "",
        a: "",
        o: k < 2 ? ["", "", "", ""] : k === 2 ? ["正确", "错误"] : [],
        x: "",
      };
  if (copy || !q) {
    edit.value.id = uid();
    edit.value.n = String(
      rows.value.reduce((n, q) => Math.max(n, Number(q.n) || 0), 0) + 1,
    );
  }
  nextTick(() => document.querySelector(".bank-editor textarea")?.focus());
}
async function changeType(k) {
  const q = edit.value;
  if (k === q.k) return;
  if (
    (q.a || q.ax || q.o.some(Boolean)) &&
    !(await ask("更改题型会清空选项、标准答案和答案附图，继续？"))
  )
    return;
  Object.assign(q, {
    k,
    o: k < 2 ? ["", "", "", ""] : k === 2 ? ["正确", "错误"] : [],
    a: "",
    ax: "",
  });
}
function removeOption(i) {
  const q = edit.value;
  q.o.splice(i, 1);
  q.a = Array.from(q.a, (c) =>
    ABC.indexOf(c) === i
      ? ""
      : ABC.indexOf(c) > i
        ? ABC[ABC.indexOf(c) - 1]
        : c,
  ).join("");
}
function answer(c) {
  const q = edit.value;
  q.a =
    q.k !== 1
      ? c
      : q.a.includes(c)
        ? q.a.replace(c, "")
        : [...q.a, c].sort().join("");
}
async function accept(again) {
  if (working.value || busy.value) return;
  const q = edit.value;
  try {
    const r = exportRows([q])[0].map((v) => String(v ?? "").trim());
    if (r.some((v) => /【图\d+】/.test(v)))
      throw Error("图片标记不完整，请移除后重新添加");
    const checked = validate(meta.value, [r]);
    if (checked.errors.length) throw Error(checked.errors[0][1]);
    const item = { ...checked.qs[0], id: q.id },
      i = rows.value.findIndex((x) => x.id === q.id);
    if (i < 0) rows.value.push(item);
    else {
      const old = rows.value[i];
      if (
        p.initial.bank &&
        JSON.stringify([old.t, old.a, old.k, old.o]) !==
          JSON.stringify([item.t, item.a, item.k, item.o]) &&
        (await ask(
          "题目或答案已修改，重置该题学习进度？",
          null,
          "重置进度",
          "保留进度",
        ))
      )
        item.id = uid();
      rows.value[i] = item;
    }
    error.value = "";
    edit.value = null;
    tab.value = "题目";
    if (again) begin(null, false, q.k, q.c);
    else
      nextTick(() => {
        if (container.value) {
          container.value.scrollTop = Math.max(
            0,
            filtered.value.findIndex((row) => row.id === item.id) *
              rowHeight.value -
              80,
          );
          container.value.scrollIntoView({ block: "nearest" });
        }
      });
  } catch (e) {
    error.value = e.message;
  }
}
async function remove(set) {
  if (!set.size || !(await ask("将 " + set.size + " 道题移入题目回收站？")))
    return;
  for (const q of rows.value) if (set.has(q.id)) trash.value.push(q);
  data.value.qs = rows.value.filter((q) => !set.has(q.id));
  selected.value.clear();
}
function submit() {
  if (busy.value || working.value || edit.value) return;
  if (!meta.value[0]?.trim()) return (error.value = "请填写题库名称");
  if (!rows.value.length && p.initial.preview)
    return (error.value = "请至少添加一道题");
  if (data.value.issues?.length) return (error.value = "请先处理待确认图片");
  let warnings = [];
  if (rows.value.length) {
    const check = validate(meta.value, exportRows(rows.value));
    warnings = check.warnings;
    if (check.errors.length)
      return (error.value =
        "第 " + (check.errors[0][0] - 1) + " 题：" + check.errors[0][1]);
  }
  busy.value = true;
  Promise.resolve(p.apply(structuredClone(toRaw(data.value)), warnings))
    .then(async () => {
      disposed = true;
      dirty.value = false;
      clearTimeout(timer);
      await (await database).delete("settings", draftKey);
      emit("close");
    })
    .catch((e) => (error.value = e.message))
    .finally(() => (busy.value = false));
}
</script>
<template>
  <div
    class="bank-editor"
    :inert="busy || !!working"
    :aria-busy="busy || !!working"
  >
    <dialog
      ref="promptBox"
      @cancel.prevent="no !== '放弃草稿' && finish(false)"
    >
      <form @submit.prevent="finish(true)">
        <h3>{{ question }}</h3>
        <input v-if="input !== null" v-model="input" aria-label="名称" />
        <div class="row">
          <button type="button" @click="finish(false)">{{ no }}</button><button
            class="solid"
          >
            {{ yes }}
          </button>
        </div>
      </form>
    </dialog>
    <dialog ref="picker" @close="moving = null">
      <template v-if="moving">
        <div class="spread">
          <h2>调整图片位置</h2>
          <button @click="picker.close()">取消</button>
        </div>
        <Picture :hash="moving.h" small />
        <input
          v-model="query"
          placeholder="搜索题号、分组或题干"
          @input="target = null"
        />
        <div class="matches">
          <button
            v-for="q in candidates"
            :key="q.id"
            :class="{ selected: q === target }"
            @click="choose(q)"
          >
            {{ q.n }} · {{ q.c }}　{{
              q.t.replace(imagePattern, "[图]").slice(0, 80)
            }}
          </button>
          <small v-if="!candidates.length">没有匹配的题目</small>
          <small v-else-if="candidates.length === 30"
            >仅显示前 30 题，可继续输入缩小范围</small
          >
        </div>
        <template v-if="target">
          <p>第 {{ target.n }} 题　<Rich :text="target.t" small /></p>
          <div class="row">
            <template v-for="(label, i) in slots"
              ><button
                v-if="!i || i > 8 || (target.k < 2 && i <= target.o.length)"
                :class="{ selected: slot === i }"
                @click="slot = i"
              >
                {{ label }}
              </button></template
            >
          </div>
          <button class="solid" @click="assign">移至{{ slots[slot] }}</button>
        </template>
      </template>
    </dialog>
    <div class="spread">
      <h1>
        {{
          edit
            ? "编辑题目"
            : initial.preview
              ? "导入前编辑"
              : initial.bank
                ? "管理题目"
                : "新建题库"
        }}
      </h1>
      <button v-if="!edit" class="solid" :disabled="busy" @click="submit">
        {{ busy ? "保存中" : initial.preview ? "应用修改" : "保存题库" }}
      </button>
    </div>
    <section v-if="edit">
      <div class="row">
        <button
          v-for="(kind, k) in kinds"
          :key="kind"
          class="kind-choice"
          :aria-pressed="k === edit.k"
          @click="changeType(k)"
        >
          <QuestionType :kind="k" />
        </button>
      </div>
      <div class="row">
        <label>题号 <input v-model="edit.n" style="width: 95px" /></label
        ><SelectMenu :title="title" :items="options" v-model="edit.c" /><button
          @click="addGroup"
        >
          新建{{ title }}
        </button>
      </div>
      <label><input type="checkbox" v-model="compress" /> 优化大图</label>
      <ImageField
        title="题目"
        v-model="edit.t"
        :compress="compress"
        @working="working += $event"
      />
      <template v-if="edit.k < 3">
        <div
          v-if="edit.k < 2"
          v-for="(_, i) in edit.o"
          :key="i"
          class="option-edit"
        >
          <ImageField
            :title="'选项' + ABC[i]"
            v-model="edit.o[i]"
            :compress="compress"
            compact
            @working="working += $event"
          /><button :disabled="edit.o.length <= 2" @click="removeOption(i)">
            移除
          </button>
        </div>
        <button v-if="edit.k < 2 && edit.o.length < 8" @click="edit.o.push('')">
          添加选项
        </button>
        <div class="row">
          <b>正确答案</b
          ><button
            v-for="(o, i) in edit.o"
            :class="{ selected: edit.a.includes(ABC[i]) }"
            @click="answer(ABC[i])"
          >
            {{ edit.k === 2 ? o : ABC[i] }}
          </button>
        </div>
      </template>
      <label v-else-if="edit.k === 3"
        >填空答案（多空用分号，同义答案用 |）<input v-model="edit.a"
      /></label>
      <ImageField
        v-else
        title="参考答案"
        v-model="edit.a"
        :compress="compress"
        @working="working += $event"
      />
      <ImageField
        v-if="edit.k !== 4"
        title="答案附图"
        v-model="edit.ax"
        :compress="compress"
        compact
        @working="working += $event"
      />
      <ImageField
        title="解析（可选）"
        v-model="edit.x"
        :compress="compress"
        @working="working += $event"
      />
      <button @click="preview = !preview">
        {{ preview ? "收起预览" : "预览" }}
      </button>
      <QuestionPreview v-if="preview" :q="edit" />
      <div class="actions row">
        <button
          @click="
            edit = null;
            error = '';
          "
        >
          取消</button
        ><button :disabled="!!working" @click="accept(true)">
          保存并继续添加</button
        ><button class="solid" :disabled="!!working" @click="accept(false)">
          保存题目
        </button>
      </div>
      <small
        >修改先保存在本机草稿中，返回列表后请{{
          initial.preview ? "应用修改并确认导入" : "保存题库"
        }}。</small
      >
    </section>
    <template v-else>
      <section>
        <details :open="!initial.bank">
          <summary v-if="initial.bank">{{ meta[0] }} · 编辑信息</summary>
          <summary v-else>基本信息</summary>
          <div class="meta-grid">
            <label>题库名称<input placeholder="必填" v-model="meta[0]" /></label
            ><label
              >分组名称<input
                v-model="meta[9]"
                placeholder="章节、单元、专题…"
                list="group-label" /></label
            ><datalist id="group-label">
              <option
                v-for="x in [
                  '章节',
                  '单元',
                  '专题',
                  '知识点',
                  '模块',
                  '课时',
                  '年份',
                ]"
              >
                {{ x }}
              </option>
            </datalist>
          </div>
          <details class="manage">
            <summary>题库信息</summary>
            <label
              v-for="(v, i) in ['简称', '分类', '描述', '版本', '作者', '备注']"
              >{{ v }}<input v-model="meta[i + 1]"
            /></label>
          </details>
        </details>
        <div class="row">
          <button
            v-for="v in [
              '题目',
              title + '管理',
              ...(images.length ? ['图片'] : []),
              '回收站',
            ]"
            :class="{ selected: tab === v }"
            @click="tab = v"
          >
            {{ v }}
          </button>
        </div>
      </section>
      <section v-if="tab === title + '管理'">
        <button class="solid" @click="addGroup">新建{{ title }}</button>
        <div
          v-for="(g, i) in groups"
          class="spread"
          draggable="true"
          @dragstart="$event.dataTransfer.setData('text/plain', i)"
          @dragover.prevent
          @drop.prevent.stop="
            reorderGroup(Number($event.dataTransfer.getData('text/plain')), i)
          "
        >
          <b>{{ g }}</b>
          <div class="row">
            <button @click="reorderGroup(i, i - 1)">上移</button
            ><button @click="reorderGroup(i, i + 1)">下移</button
            ><button @click="rename(g)">改名或合并</button
            ><button @click="rename(g, true)">删除</button>
          </div>
        </div>
      </section>
      <section v-else-if="tab === '图片'">
        <div class="row">
          <button
            v-for="f of ['全部', '待确认', '重复图片']"
            :class="{ selected: imageFilter === f }"
            @click="imageFilter = f"
          >
            {{ f }}
          </button>
        </div>
        <p>
          {{ media.length }} 张独立图片 ·
          {{ data.issues?.length || 0 }} 张待确认
        </p>
        <div
          v-for="(img, idx) of imageList.slice(imgPage * 20, imgPage * 20 + 20)"
          :key="[img.h, img.i, img.j, img.index, idx].join('/:')"
          class="image-row"
        >
          <Picture v-if="img.h" :hash="img.h" small /><span>{{
            img.i < 0
              ? img.issue[1]
              : "题号 " +
                rows[img.i].n +
                " · " +
                slots[img.j] +
                " · 图" +
                (img.index + 1)
          }}</span>
          <div class="image-actions">
            <button v-if="img.i >= 0" @click="begin(rows[img.i])">
              编辑题目</button
            ><button v-if="img.h" @click="locate(img)">调整位置</button
            ><button
              v-if="img.issue"
              @click="data.issues.splice(data.issues.indexOf(img.issue), 1)"
            >
              忽略
            </button>
          </div>
        </div>
        <div class="spread">
          <button :disabled="!imgPage" @click="imgPage--">上一页</button
          ><small
            >{{ imgPage + 1 }} /
            {{ Math.max(1, Math.ceil(imageList.length / 20)) }}</small
          ><button
            :disabled="(imgPage + 1) * 20 >= imageList.length"
            @click="imgPage++"
          >
            下一页
          </button>
        </div>
      </section>
      <section v-else :key="tab">
        <div class="spread">
          <b>{{ filtered.length }} 道题</b
          ><button v-if="tab === '题目'" class="solid" @click="begin()">
            添加题目
          </button>
        </div>
        <div class="row">
          <input placeholder="搜索题目" v-model="filter" /><SelectMenu
            title="题型"
            question-types
            :items="[{ label: '全部题型', value: '' }, ...allTypes]"
            v-model="type"
          /><SelectMenu
            :title="title"
            :items="[{ label: '全部' + title, value: '' }, ...options]"
            v-model="group"
          />
        </div>
        <div v-if="tab === '题目'" class="row">
          <button
            @click="
              selected = new Set(selected.size ? [] : filtered.map((q) => q.id))
            "
          >
            {{ selected.size ? "取消选择" : "选择全部" }}</button><button
            @click="rows.forEach((q, i) => (q.n = String(i + 1)))"
          >
            重新编号
          </button>
          <template v-if="selected.size"
            ><SelectMenu
              title="移动到"
              v-model="moveTo"
              :items="options"
            /><button
              :disabled="!moveTo"
              @click="
                rows.forEach((q) => {
                  if (selected.has(q.id)) q.c = moveTo;
                });
                selected.clear();
              "
            >
              移动</button
            ><button @click="remove(selected)">
              删除 {{ selected.size }} 题
            </button></template
          >
        </div>
        <div
          class="listing"
          ref="container"
          @scroll="top = $event.target.scrollTop"
        >
          <div :style="{ height: filtered.length * rowHeight + 'px' }">
            <div
              :style="{ transform: 'translateY(' + start * rowHeight + 'px)' }"
            >
              <div v-for="q in list" :key="q.id" class="item">
                <div class="line">
                  <input
                    v-if="tab === '题目'"
                    type="checkbox"
                    v-model="selected"
                    :value="q.id"
                  /><QuestionType :kind="q.k" /><small
                    >{{ q.n }} · {{ q.c }}</small
                  ><span><Rich :text="q.t" small /></span>
                </div>
                <div class="row" v-if="tab === '题目'">
                  <button @click="begin(q)">编辑</button
                  ><button @click="begin(q, true)">复制</button
                  ><button @click="shiftRow(q, -1)">上移</button
                  ><button @click="shiftRow(q, 1)">下移</button
                  ><button @click="remove(new Set([q.id]))">删除</button>
                </div>
                <button
                  v-else
                  @click="
                    rows.push(q);
                    trash.splice(trash.indexOf(q), 1);
                  "
                >
                  恢复
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>
    <p v-if="error" role="alert" class="toast">
      {{ error }} <button @click="error = ''">关闭</button>
    </p>
  </div>
</template>
<style scoped>
.bank-editor {
  min-width: 0;
  margin: auto;
}
.bank-editor section {
  display: grid;
  gap: 15px;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
}
.bank-editor label {
  color: var(--muted);
  font-size: 14px;
}
.bank-editor label input:not([type="checkbox"]) {
  display: block;
  width: 100%;
  margin-top: 6px;
}
.meta-grid {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 14px;
}
.listing {
  max-height: 58dvh;
  overflow: auto;
  overscroll-behavior: contain;
}
.kind-choice {
  padding: 5px;
  min-height: 44px;
}
.kind-choice[aria-pressed="true"] {
  box-shadow: inset 0 0 0 2px var(--green);
}
.item {
  height: max(112px, 7rem);
  border-bottom: 1px solid var(--line);
  padding: 6px 0;
}
.item .row {
  flex-wrap: nowrap;
  overflow-x: auto;
  gap: 4px;
}
.item button {
  flex-shrink: 0;
  padding: 6px 10px;
  color: var(--green);
  font-size: 13px;
}
.line {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 58px;
  overflow: hidden;
}
.line > span:not(.kind-label),
.line small {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.line small {
  max-width: 48%;
  flex-shrink: 0;
}
.option-edit {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}
.actions {
  position: sticky;
  bottom: 0;
  background: var(--panel);
  padding: 8px 0;
  z-index: 1;
}
@media (max-width: 700px) {
  .meta-grid {
    grid-template-columns: 1fr;
  }
  .actions {
    bottom: 70px;
  }
  .bank-editor section {
    padding: 14px;
  }
  .actions button,
  .item button {
    padding: 7px;
    font-size: 13px;
  }
  .bank-editor .row {
    gap: 4px;
  }
}
dialog {
  inset: 0;
  margin: auto;
  padding: 20px;
  width: 500px;
  max-height: 85dvh;
  overflow: auto;
  overflow-wrap: anywhere;
}
dialog input {
  width: 100%;
  margin: 10px 0;
}
dialog > .solid {
  margin-top: 14px;
}
dialog .row {
  margin-top: 12px;
}
.matches {
  max-height: 26dvh;
  overflow: auto;
  display: grid;
  gap: 4px;
  margin-bottom: 14px;
}
.matches button {
  text-align: left;
  overflow-wrap: anywhere;
}
.image-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  border-bottom: 1px solid var(--line);
  padding-bottom: 10px;
}
.image-row > span:nth-child(2) {
  flex: 1;
  min-width: 110px;
  overflow-wrap: anywhere;
}
.image-row button {
  padding: 8px;
  color: var(--green);
}
.image-actions {
  display: flex;
  margin-left: auto;
}
@media (max-width: 580px) {
  .image-actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
