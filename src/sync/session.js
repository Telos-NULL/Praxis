import { client, detect } from "./platform.js";
import { seal, unlock } from "../vault.js";
import { database, spaceName } from "../data.js";
export const lock = (fn) => navigator.locks.request(spaceName + "-sync", fn);
export async function probe(url, branch, token) {
  const platform = detect(url);
  if (!platform) throw Error("请填写 Gitee 或 GitHub 仓库的完整 HTTPS 地址");
  const api = client(platform, url, token, branch);
  const info = await api.check();
  if (platform === "github" && info.repo.toLowerCase() === "telos-null/praxis")
    throw Error("不能绑定 Praxis 网页源码仓库");
  const index = await api.read("praxis-v3/manifest.json");
  if (index && JSON.parse(index.text).schema !== 3)
    throw Error("云端数据格式不匹配");
  const readme = await api.read("README.md");
  return {
    repo: "https://" + platform + ".com/" + info.repo,
    branch: info.branch,
    public: info.visibility === "公共",
    identity: platform + "/" + info.repositoryId + "/" + info.branch,
    hasData: !!index,
    hasReadme: !!readme,
  };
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
  store.put(true, "overwrite-confirmed");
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
