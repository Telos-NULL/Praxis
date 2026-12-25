import { client, detect } from "./platform.js";
import { seal, unlock } from "../vault.js";
import { database, spaceName } from "../data.js";
export const lock = (fn, signal) =>
  navigator.locks.request(spaceName + "-sync", { signal }, fn);
export async function probe(url, branch, token, discover = false, task = {}) {
  const platform = detect(url);
  if (!platform) throw Error("请填写 Gitee 或 GitHub 仓库的完整 HTTPS 地址");
  const api = client(platform, url, token, branch, task);
  const info = await api.check(discover);
  if (platform === "github" && info.repo.toLowerCase() === "telos-null/praxis")
    throw Error("不能绑定 Praxis 网页源码仓库");
  const target =
    branch.trim() ||
    info.branch ||
    (discover && !info.branches.length ? "main" : "");
  const create = discover && !info.branches.includes(target);
  if (create && info.branches.length && !info.branch)
    return { choices: info.branches };
  if (
    create &&
    (!target ||
      target.startsWith("-") ||
      target.endsWith(".") ||
      target.includes("..") ||
      target.includes("@{") ||
      target
        .split("/")
        .some((x) => !x || x.startsWith(".") || x.endsWith(".lock")) ||
      [...target].some((x) => x <= " " || "~^:?*[\\".includes(x)))
  )
    throw Error("请输入有效的分支名称");
  const source = create ? info.branch : "";

  const empty = create && !source;
  const index = empty ? null : await api.read("praxis-v3/manifest.json");
  if (index) {
    const manifest = JSON.parse(index.text);
    if (manifest.schema !== 3 || !Array.isArray(manifest.blocks))
      throw Error("云端数据格式不匹配");
  }
  const readme = empty ? null : await api.read("README.md");
  return {
    repo: "https://" + platform + ".com/" + info.repo,
    branch: target,
    public: info.visibility === "公共",
    identity: platform + "/" + info.repositoryId + "/" + target,
    hasData: !!index,
    hasReadme: !!readme,
    create,
    source,
    readmeSha: readme?.sha,
  };
}
export async function initializeBinding(info, token, task = {}) {
  const verify = async () => {
    const current = await probe(info.repo, info.branch, token, true, task);
    if (
      current.identity !== info.identity ||
      current.public !== info.public ||
      current.readmeSha !== info.readmeSha ||
      current.source !== info.source ||
      current.create !== info.create ||
      current.hasData !== info.hasData
    )
      throw Error("仓库状态已变化，请重新确认绑定");
  };
  if (info.create || info.public) await verify();
  if (!info.create) return info;
  const api = client(detect(info.repo), info.repo, token, info.branch, {
    ...task,
    expectedRepo: { id: info.identity.split("/")[1], private: !info.public },
  });
  try {
    await api.initialize(info.source, info.branch);
  } catch (e) {
    task.signal?.throwIfAborted();
    if (e.status === 401 && !e.authRejected && info.source) {
      const current = await probe(info.repo, info.branch, token, true, task);
      if (
        current.create &&
        current.identity === info.identity &&
        current.public === info.public &&
        current.source === info.source &&
        current.readmeSha === info.readmeSha
      ) {
        await api.initialize(info.source, info.branch);
      } else if (current.create) throw Error("仓库状态已变化，请重新绑定");
    } else {
      if (e.name === "TimeoutError") throw e;
      e.message = "初始化未完成，请检查分支和写入权限。" + e.message;
      throw e;
    }
  }
  const result = await probe(info.repo, info.branch, token, false, task);
  if (
    result.identity !== info.identity ||
    result.public !== info.public ||
    result.readmeSha !== info.readmeSha
  )
    throw Error("新分支状态已变化，请重新确认");
  return result;
}
export async function recover(vault, password, identity) {
  const d = await database;
  return unlock(
    vault,
    password,
    identity,
    await d.get("settings", "device-key"),
  );
}
export async function authorize(
  info,
  token,
  mode,
  password,
  auto,
  board,
  previous,
) {
  const d = await database;
  const secrets =
    mode === "session" ? {} : await seal(token, password, info.identity, mode);
  const tx = d.transaction("settings", "readwrite"),
    store = tx.store;
  const existing = await store.get("space");
  if (existing !== previous || (existing && existing !== info.identity)) {
    tx.abort();
    await tx.done.catch(() => {});
    throw Error("仓库绑定已变更，请刷新后重试");
  }
  store.put(info.identity, "space");
  store.put(info, "bound");
  store.put({ url: info.repo, branch: info.branch, auto }, "config");
  store.put(board, "board-enabled");
  if (secrets.key) store.put(secrets.key, "device-key");
  else store.delete("device-key");
  if (secrets.vault) store.put(secrets.vault, "vault");
  else store.delete("vault");
  await tx.done;
  return secrets.vault;
}
export async function clearAccess(remove = false) {
  const d = await database;
  const tx = d.transaction(
      remove ? ["settings", "blocks", "events", "queue"] : ["settings"],
      "readwrite",
    ),
    store = tx.objectStore("settings");
  store.delete("device-key");
  store.delete("vault");
  if (remove) {
    const old = await store.get("space");
    for (const key of await store.getAllKeys()) {
      if (
        [
          "bound",
          "config",
          "space",
          "head",
          "objectTotals",
          "board-cache",
          "last-success",
          "board-enabled",
          "overwrite-confirmed",
        ].includes(key) ||
        key.startsWith(old + ":") ||
        key.startsWith("counted/")
      )
        store.delete(key);
    }
    tx.objectStore("blocks").clear();
    const queue = tx.objectStore("queue");
    let cursor = await tx.objectStore("events").openCursor();
    while (cursor) {
      queue.put(cursor.value, cursor.key);
      cursor = await cursor.continue();
    }
  }
  await tx.done;
}
export function spaces() {
  return [
    "praxis-v3",
    ...JSON.parse(localStorage.getItem("praxis-spaces") || "[]").filter((n) =>
      /^praxis-v3-[a-f0-9-]{36}$/.test(n),
    ),
  ];
}
export function switchSpace(name) {
  if (!name) {
    name = "praxis-v3-" + crypto.randomUUID();
    localStorage.setItem(
      "praxis-spaces",
      JSON.stringify([...spaces().slice(1), name]),
    );
  }
  localStorage.setItem("praxis-active", name);
  location.reload();
}
