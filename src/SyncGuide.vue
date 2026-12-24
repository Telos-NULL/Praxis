<script setup>
import { ref, computed, watch } from "vue";
import { BookOpen, ChevronDown, ExternalLink, Copy } from "@lucide/vue";
import { detect } from "./sync/platform.js";
const props = defineProps({ url: String });
const expanded = defineModel({ default: false });
const provider = ref("gitee"),
  copied = ref(""),
  root = ref();
const github = computed(() => provider.value === "github");
const site = computed(() =>
  github.value ? "https://github.com" : "https://gitee.com",
);
watch(
  () => detect(props.url || ""),
  (v) => {
    if (v) provider.value = v;
  },
  { immediate: true },
);

function toggle() {
  expanded.value = !expanded.value;
  if (expanded.value)
    provider.value = detect(props.url || "") || provider.value;
  else {
    root.value.querySelector("button").focus({ preventScroll: true });
    root.value.querySelector("button").scrollIntoView({ block: "start" });
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText("Praxis-Data");
    copied.value = "已复制";
  } catch {
    copied.value = "请手动复制";
  }
  setTimeout(() => (copied.value = ""), 2000);
}
const faq = [
  [
    "为什么提示没有分支？",
    "空仓库没有默认分支。请在仓库首页创建 README.md 并提交一次。",
  ],
  [
    "为什么提示令牌无效？",
    "确认平台、令牌类型和有效期。GitHub 需要 github_pat_ 开头的细粒度令牌。",
  ],
  [
    "为什么没有写入权限？",
    "检查令牌授权的仓库、文件写入权限和分支保护。同一仓库能读取不代表能写入。",
  ],
  [
    "换设备后没有题目怎么办？",
    "先在原设备同步至待上传为 0，在同步设置中选择「仓库转移」生成密令。新设备点「导入转移密令」，输入密令与转移密码，核对仓库后确认绑定。也可手动填写同一仓库、分支和令牌。",
  ],
  [
    "忘记本地密码怎么办？",
    "清除本机令牌，再填入有效令牌，设置新的本地密码。清除令牌不会删除题库，也不会撤销平台上的令牌。",
  ],
  [
    "如何更换仓库？能同时使用两个平台吗？",
    "一个本地空间只绑定一个平台、仓库和分支。切换前导出完整备份，可新建独立本地空间绑定另一仓库。",
  ],
  [
    "何时自动同步？",
    "解锁后每两分钟检查，也会在待上传达到 30 条、结束练习、恢复网络和返回前台时尝试。网页关闭后无法继续。",
  ],
  [
    "怎样避免丢失记录？",
    "离开前确认同步成功且待上传为 0，定期导出备份。不要手动修改数据索引或分片。",
  ],
];
</script>
<template>
  <div class="sync-guide" ref="root">
    <button
      class="guide-head"
      :aria-expanded="expanded"
      aria-controls="sync-instructions"
      @click="toggle"
    >
      <BookOpen />云端同步配置教程<span
        >{{ expanded ? "收起" : "展开" }}教程</span
      ><ChevronDown />
    </button>
    <div
      id="sync-instructions"
      class="guide-expand"
      :class="{ expanded }"
      :inert="!expanded"
    >
      <div>
        <div class="guide-body">
          <div class="guide-switch">
            <button
              v-for="v in ['gitee', 'github']"
              :aria-pressed="provider === v"
              :class="{ selected: provider === v }"
              @click="provider = v"
            >
              {{ v === "github" ? "GitHub" : "Gitee（推荐）" }}
            </button>
          </div>
          <ol>
            <li>
              <b>登录 {{ github ? "GitHub" : "Gitee" }}</b>
              <p>使用自己的账号。没有账号可先注册。</p>
              <a
                :href="site + '/login'"
                target="_blank"
                rel="noopener noreferrer"
                >前往登录 <ExternalLink
              /></a>
              <a
                :href="github ? site + '/signup' : site + '/login'"
                target="_blank"
                rel="noopener noreferrer"
                >{{ github ? "注册账号" : "登录页点此注册" }} <ExternalLink
              /></a>
            </li>
            <li>
              <b>新建独立的私有数据仓库</b>
              <p>
                建议名称 <code>Praxis-Data</code
                ><button @click="copy"><Copy />{{ copied || "复制" }}</button>
              </p>
              <p>
                {{
                  github
                    ? "Visibility 选 Private，开启 Add README。"
                    : "选择「私有」，勾选使用 README 文件初始化仓库。"
                }}请勿绑定 Praxis 源码仓库。
              </p>
              <a
                :href="site + (github ? '/new' : '/projects/new')"
                target="_blank"
                rel="noopener noreferrer"
                >新建仓库 <ExternalLink
              /></a>
            </li>
            <li>
              <b>{{ github ? "创建细粒度令牌" : "生成私人令牌" }}</b>
              <p v-if="github">
                打开 Settings → Developer settings → Personal access tokens →
                Fine-grained tokens。名称填 Praxis，选择有效期。Repository
                access 选 Only select repositories，只选你的数据仓库。在
                Repository permissions 将 Contents 设为 Read and
                write，生成并复制令牌。
              </p>
              <p v-else>
                在头像 → 设置 → 私人令牌中生成新令牌。名称填
                Praxis，选择仓库读写权限（projects），不要额外授予管理权限，确认后复制。若可限定仓库，只授权你的数据仓库。
              </p>
              <a
                :href="
                  site +
                  (github
                    ? '/settings/personal-access-tokens/new'
                    : '/profile/personal_access_tokens')
                "
                target="_blank"
                rel="noopener noreferrer"
                >{{ github ? "创建细粒度令牌" : "打开私人令牌设置" }}
                <ExternalLink
              /></a>
              <p class="bad">
                令牌仅填入下方令牌框。不要写进 README、题库或截图。
              </p>
            </li>
            <li>
              <b>填写下方四项配置</b>
              <p>
                仓库地址填仓库首页链接，例如
                <code>{{ site }}/你的用户名/Praxis-Data</code
                >。分支留空自动识别。粘贴刚复制的令牌，不能使用账号密码。
              </p>
              <p>
                默认在此浏览器加密记住令牌，打开时自动恢复。共用设备建议取消勾选，刷新后只记住仓库。也可设置至少
                10 个字符的本地密码，每次打开时解锁。仓库中的学习数据未加密。
              </p>
            </li>
            <li>
              <b>开始同步</b>
              <p>
                点「测试连接」只读检查，再点「绑定个人数据仓库」。核对仓库和分支后确认合并。私有仓库默认整份覆盖根目录
                README.md，不保留原文，可在绑定前关闭看板。同步完成后检查待上传是否为
                0。
              </p>
            </li>
          </ol>
          <h3>常见问题</h3>
          <details v-for="[title, answer] in faq" :key="title">
            <summary>{{ title }}</summary>
            <p>{{ answer }}</p>
          </details>
          <button class="guide-end" @click="toggle">收起教程 ↑</button>
        </div>
      </div>
    </div>
  </div>
</template>
