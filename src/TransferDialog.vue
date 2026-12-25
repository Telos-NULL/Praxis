<script setup>
import { ref, onBeforeUnmount, computed } from "vue";
import { X, Check, Copy } from "@lucide/vue";
import { createTransfer, readTransfer } from "./transfer.js";
import { probe } from "./sync/session.js";
const props = defineProps([
  "bound",
  "boardEnabled",
  "token",
  "auto",
  "pending",
  "count",
  "save",
]);
const emit = defineEmits(["close", "space", "sync", "unlock"]);
const generating = ref(!!props.bound && !!props.token),
  password = ref(""),
  repeat = ref(""),
  code = ref(""),
  error = ref(""),
  show = ref(false),
  copied = ref(false),
  loading = ref(false),
  hours = ref(24),
  info = ref(),
  remember = ref(true),
  auto = ref(true),
  local = ref(""),
  board = ref(true),
  risk = ref(false);
const different = computed(
  () =>
    props.bound && info.value && props.bound.identity !== info.value.identity,
);
const controller = new AbortController();
let credentials,
  disposed = false;
function reset(mode) {
  generating.value = mode;
  password.value = repeat.value = code.value = error.value = local.value = "";
  info.value = credentials = null;
  copied.value = show.value = risk.value = false;
  board.value = true;
}
onBeforeUnmount(() => {
  disposed = true;
  controller.abort();
  reset(false);
});
async function verify() {
  loading.value = true;
  error.value = "";
  try {
    if (generating.value) {
      if (!props.token || !props.bound) throw Error("请先解锁或授权仓库");
      if (password.value.trim().length < 12)
        throw Error("请设置至少 12 个字符的转移密码");
      if (password.value !== repeat.value) throw Error("两次密码不一致");
      const b = props.bound,
        t = props.token;
      const checked = await probe(b.repo, b.branch, t, false, {
        signal: controller.signal,
      });
      if (disposed) return;
      if (
        checked.identity !== b.identity ||
        checked.public !== b.public ||
        t !== props.token
      )
        throw Error("仓库身份或可见性发生变化，请重新验证绑定");
      const result = await createTransfer(
        checked,
        t,
        props.auto,
        password.value,
        hours.value,
      );
      if (!disposed) {
        code.value = result;
        password.value = repeat.value = "";
      }
    } else {
      const data = await readTransfer(code.value, password.value);
      if (disposed) return;
      const checked = await probe(data.repo, data.branch, data.token, false, {
        signal: controller.signal,
      });
      if (disposed) return;
      if (checked.identity !== data.identity || checked.public !== data.public)
        throw Error("仓库身份、分支或可见性不匹配");
      credentials = data;
      info.value = checked;
      auto.value = data.auto;
      board.value =
        !checked.public &&
        (props.bound?.identity === checked.identity
          ? props.boardEnabled
          : true);
      code.value = password.value = "";
    }
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}
async function bind() {
  loading.value = true;
  try {
    if (Date.now() > credentials.expires) throw Error("密令已过期，请重新生成");
    if (
      different.value &&
      !confirm("更换绑定会保留本地数据并上传至新仓库。确认继续？")
    )
      return;
    await props.save({ ...info.value }, credentials.token, {
      remember: remember.value,
      auto: auto.value,
      local: local.value,
      board: board.value,
    });
    emit("close");
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(code.value);
    copied.value = true;
  } catch {
    show.value = true;
    error.value = "请手动复制完整密令";
  }
}
</script>
<template>
  <div class="spread">
    <h2>仓库转移</h2>
    <button aria-label="关闭仓库转移" @click="emit('close')"><X /></button>
  </div>
  <fieldset class="transfer" :disabled="loading">
    <div v-if="bound && !info" class="row">
      <button :class="{ selected: generating }" @click="reset(true)">
        生成密令</button
      ><button :class="{ selected: !generating }" @click="reset(false)">
        导入密令
      </button>
    </div>
    <template v-if="generating">
      <p>{{ bound?.repo }} · {{ bound?.branch }}</p>
      <p v-if="pending">
        还有 {{ pending }} 条本地记录未上传，密令不包含这些记录。<button
          @click="emit('sync')"
        >
          先同步
        </button>
      </p>
      <p v-if="!token">
        <button @click="emit('unlock')">请先解锁或授权</button>
      </p>
      <template v-else-if="!code">
        <input
          type="password"
          autocomplete="new-password"
          v-model="password"
          placeholder="转移密码（至少 12 个字符）"
        />
        <input
          type="password"
          autocomplete="new-password"
          v-model="repeat"
          placeholder="再次输入转移密码"
        />
        <div class="row">
          应用有效期<button
            v-for="h in [1, 24, 168]"
            :class="{ selected: hours === h }"
            @click="hours = h"
          >
            {{ h === 168 ? "7 天" : h + " 小时" }}
          </button>
        </div>
        <button class="solid" @click="verify">生成加密转移密令</button>
      </template>
      <template v-else>
        <strong>密令已生成</strong>
        <textarea
          v-if="show"
          readonly
          :value="code"
          aria-label="已生成密令"
        ></textarea>
        <div class="row">
          <button class="solid" @click="copy">
            <component :is="copied ? Check : Copy" />{{
              copied ? "已复制" : "复制密令"
            }}</button
          ><button @click="show = !show">
            {{ show ? "隐藏" : "显示密令" }}</button
          ><button @click="reset(true)">清除密令</button>
        </div>
      </template>
      <small
        >密令含加密的仓库令牌，请与密码分开传递。密令可重复使用，有效期由本应用检查。若两者泄露，请到平台撤销令牌。清除页面内容不会清空剪贴板。</small
      >
    </template>
    <template v-else-if="!info">
      <p>在原设备生成密令，粘贴后输入转移密码。解密在此浏览器完成。</p>
      <textarea
        v-model="code"
        spellcheck="false"
        autocomplete="off"
        placeholder="粘贴 PRAXIS-T1. 开头的密令"
      ></textarea>
      <input
        type="password"
        autocomplete="off"
        v-model="password"
        placeholder="输入转移密码"
        @keyup.enter="verify"
      />
      <button class="solid" @click="verify">解密并验证仓库</button>
    </template>
    <template v-else>
      <strong>仓库验证成功</strong>
      <p>
        {{ info.repo }} · {{ info.branch }} ·
        {{ info.public ? "公共" : "私有" }}
      </p>
      <div v-if="different" class="bad">
        当前已绑定
        {{
          bound.repo
        }}。建议新建独立空间后重新粘贴密令，避免混合学习记录。<button
          @click="emit('space')"
        >
          新建独立空间
        </button>
      </div>
      <p>将合并本机 {{ count }} 个题库与远端记录，原设备继续使用。</p>
      <label><input type="checkbox" v-model="remember" />记住访问令牌</label>
      <input
        v-if="remember"
        v-model="local"
        type="password"
        autocomplete="new-password"
        placeholder="可选本地密码（至少 10 位），留空使用设备加密"
      />
      <label><input type="checkbox" v-model="auto" />自动同步</label>
      <label v-if="!info.public"
        ><input
          type="checkbox"
          v-model="board"
        />在仓库首页展示学习进度（整份覆盖 README.md）</label
      >
      <label v-else class="bad"
        ><input
          type="checkbox"
          v-model="risk"
        />我同意公开题目、答案及学习记录</label
      >
      <div class="row">
        <button @click="reset(false)">返回</button
        ><button class="solid" :disabled="info.public && !risk" @click="bind">
          {{ different ? "更换绑定并同步" : "确认绑定并同步" }}
        </button>
      </div>
    </template>
  </fieldset>
  <p v-if="loading" role="status">正在处理，请稍候…</p>
  <p v-if="error" role="alert" class="bad">{{ error }}</p>
</template>
<style scoped>
.transfer {
  border: 0;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 14px;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
}
.transfer p {
  margin: 0;
}
.transfer textarea {
  min-height: 110px;
  resize: vertical;
}
.transfer label {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
