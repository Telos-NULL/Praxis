import { transport, waitFor } from "./transport.js";
export const names = { gitee: "Gitee", github: "GitHub" };
export function detect(input) {
  return input
    .trim()
    .match(/^https:\/\/(github|gitee)\.com\//i)?.[1]
    .toLowerCase();
}
export function repoPath(platform, input) {
  if (
    !Object.hasOwn(names, platform) ||
    (detect(input) && detect(input) !== platform)
  )
    throw Error("仓库地址与平台不符");
  const repo = input
    .trim()
    .replace(/^https:\/\/(github|gitee)\.com\//i, "")
    .replace(/\/$/, "")
    .replace(/\.git$/i, "");
  if (!/^[\w-]+\/[\w.-]+$/.test(repo) || /\/\.+$/.test(repo))
    throw Error(
      "请粘贴仓库首页的完整 HTTPS 地址，不要包含分支、文件路径或令牌",
    );
  return repo;
}
export function repoUrl(platform, input) {
  return input
    ? "https://" + platform + ".com/" + repoPath(platform, input)
    : "";
}
export function client(platform, input, token, branch = "", task = {}) {
  const gitee = platform === "gitee";
  const repo = repoPath(platform, input);
  if (!token.trim()) throw Error("请填写对应平台的访问令牌");
  if (gitee && /^(gh[pousr]_|github_pat_)/.test(token.trim()))
    throw Error("请使用 Gitee 仓库级私人令牌");
  if (!gitee && /^(gh[pousr]_|[0-9a-f]{40}$)/i.test(token.trim()))
    throw Error("请使用 GitHub 细粒度令牌，仅授权数据仓库");
  if (!gitee && !/^github_pat_[a-zA-Z0-9_]+$/.test(token.trim()))
    throw Error("请输入 GitHub 细粒度令牌");
  if (branch.trim() === "." || branch.trim() === "..") throw Error("无效分支");
  if (/[\r\n]/.test(token.trim())) throw Error("令牌格式错误");
  const base =
    (gitee ? "https://gitee.com/api/v5" : "https://api.github.com") +
    "/repos/" +
    repo;

  let head,
    treeBase,
    disableBatch = false;
  const stats = task.stats;
  const policy = transport(gitee, task);
  // Coalesce concurrent challenges. Never replay a write without checking its result.
  let checking,
    verifiedRepo = task.expectedRepo;
  async function verifyAuthorization() {
    for (const [i, ms] of [500, 1500].entries()) {
      task.report?.("正在重新验证…");
      await waitFor(ms, task.signal);
      try {
        const info = await send();
        if (
          !info.id ||
          typeof info.private !== "boolean" ||
          (verifiedRepo &&
            (String(verifiedRepo.id) !== String(info.id) ||
              verifiedRepo.private !== info.private))
        )
          throw Error("仓库身份或可见性已变更，请重新验证");
        return { info, retries: i + 1 };
      } catch (e) {
        e.retries = i + 1;
        if (e.status !== 401) throw e;
        if (i === 1) {
          e.authRejected = true;
          e.message = "授权验证失败，请检查令牌是否有效";
          throw e;
        }
      }
    }
  }
  async function request(suffix = "", method = "GET", body, raw, file) {
    try {
      return await send(suffix, method, body, raw, file);
    } catch (e) {
      if (e.status !== 401) throw e;
      checking ??= verifyAuthorization().finally(() => {
        checking = null;
      });
      let verified;
      try {
        verified = await checking;
      } catch (err) {
        // A failed repository probe must never be treated as a missing file.
        if (err.status === 404)
          throw Object.assign(Error("仓库不存在或当前令牌无权访问"), {
            probeStatus: 404,
            requestStep: "验证仓库",
            requestMs: err.requestMs,
            retries: err.retries,
          });
        throw err;
      }
      if (!suffix) return verified.info;
      try {
        if (method !== "GET") {
          if (!suffix.startsWith("/contents/")) throw e;
          const current = await readFile(file, branch);
          if (
            current?.sha &&
            current.text ===
              new TextDecoder("utf-8", { ignoreBOM: true }).decode(
                Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0)),
              )
          )
            return { content: { sha: current.sha } };
          if ((current?.sha || null) !== (body.sha || null))
            throw Error("远程版本已变化，请重新同步");
        }
        return await send(suffix, method, body, raw, file);
      } catch (err) {
        err.retries = verified.retries;
        throw err;
      }
    }
  }
  async function send(
    suffix = "",
    method = "GET",
    body,
    raw = false,
    file = "praxis-v3/manifest.json",
  ) {
    task.signal?.throwIfAborted();
    const writing = method !== "GET";
    const payload = body ? JSON.stringify(body) : undefined;
    const step =
      writing && (suffix === "/branches" || suffix === "/git/refs")
        ? "创建分支"
        : writing
          ? "上传 " + file
          : !suffix
            ? "验证仓库"
            : suffix.startsWith("/branches")
              ? "检查分支"
              : suffix.startsWith("/commits")
                ? "读取提交历史"
                : suffix.startsWith("/contents?")
                  ? "核对仓库根目录"
                  : "读取 " + file;
    if (
      !writing &&
      (file.startsWith("praxis-v3/objects/") ||
        file.startsWith("praxis-v3/media/"))
    )
      await policy.pace();
    task.signal?.throwIfAborted();
    const started = Date.now();
    try {
      const timeout = AbortSignal.timeout(
        writing
          ? 30000
          : !suffix || suffix.startsWith("/branches")
            ? 10000
            : 15000,
      );
      task.report?.(step, method);
      if (stats) {
        stats.requests++;
        if (body) stats.sent += bytes(payload);
      }
      const network = (e) => {
        task.signal?.throwIfAborted();
        if (timeout.aborted) throw timeout.reason;
        if (e instanceof TypeError)
          throw Object.assign(
            Error("浏览器未能完成网络请求，请检查连接、代理或跨域限制"),
            { network: true },
          );
        throw e;
      };
      const res = await fetch(base + suffix, {
        method,
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
        signal: task.signal ? AbortSignal.any([task.signal, timeout]) : timeout,
        headers: {
          Authorization: "Bearer " + token.trim(),
          Accept: raw
            ? "application/vnd.github.raw+json"
            : gitee
              ? "application/json"
              : "application/vnd.github+json",
          ...(writing ? { "Content-Type": "application/json" } : {}),
        },
        body: payload,
      }).catch(network);
      if (!res.ok)
        throw Object.assign(
          Error(
            {
              401: "仓库可访问，但当前操作授权失败，请检查权限后重试",
              403: writing
                ? "写入被拒绝，请检查仓库文件写权限、分支保护或访问频率"
                : "权限不足或访问频率受限",
              404: "仓库、分支或版本不存在，请检查授权",
              409: "远程版本已变化，请重新同步",
              422: "文件版本或分支有变，请重新检查",
              429: "请求频繁，请稍后重试",
            }[res.status] ||
              (res.status >= 500
                ? "平台服务暂时不可用，请稍后重试"
                : names[platform] + " 请求失败 " + res.status),
          ),
          {
            status: res.status,
            retryAfter:
              Math.max(0, Number(res.headers.get("retry-after")) || 0) * 1000,
          },
        );
      const text = await res.text().catch(network);
      if (stats) stats.received += bytes(text);
      let response;
      try {
        response = raw ? text : JSON.parse(text);
      } catch {
        throw Error("平台返回的数据格式异常，请稍后重试");
      }
      task.signal?.throwIfAborted();
      return response;
    } catch (e) {
      task.signal?.throwIfAborted();
      e.requestStep =
        step +
        " · " +
        method +
        (suffix.startsWith("/git/blobs/") ? " · Blob" : "");
      e.requestMs = Date.now() - started;
      throw e;
    }
  }
  async function listBranches() {
    const seen = new Set();
    for (let page = 1; ; page++) {
      let items;
      try {
        items = await request("/branches?per_page=100&page=" + page);
      } catch (e) {
        if (e.status === 409 && page === 1) return [];
        if (e.status === 404)
          e.message = "无法读取分支列表，请检查令牌的仓库内容读取权限";
        throw e;
      }
      if (!Array.isArray(items) || items.some((item) => !item?.name))
        throw Error("无法识别分支列表，请重试");
      const before = seen.size;
      for (const item of items) seen.add(item.name);
      if (items.length < 100) break;
      if (seen.size === before) throw Error("分支列表分页异常，请重试");
    }

    return [...seen];
  }
  async function check(discover = false) {
    const probe =
      !discover && branch.trim()
        ? request("/branches/" + encodeURIComponent(branch.trim())).catch(
            (error) => ({ error }),
          )
        : null;
    let info;
    try {
      info = await request();
    } catch (e) {
      if (e.status === 404)
        e.message = "找不到仓库或令牌无权访问，请核对仓库地址及授权范围";
      throw e;
    }
    if (typeof info.private !== "boolean")
      throw Error("无法确认仓库可见性，已停止同步");
    if (!/^[1-9]\d*$/.test(String(info.id)))
      throw Error("无法核对仓库 ID，已停止同步");
    const result = {
      repo,
      visibility: info.private ? "私有" : "公共",
      repositoryId: String(info.id),
    };
    verifiedRepo = info;
    const preferred = info.default_branch;
    branch = branch.trim() || preferred || "";
    // Only enumerate all branches during discovery, not on each scheduled sync.
    if (!discover && branch) {
      try {
        const branchInfo = await (probe ||
          request("/branches/" + encodeURIComponent(branch)));
        if (branchInfo?.error) throw branchInfo.error;
        if (/^[a-f0-9]{40,64}$/i.test(branchInfo?.commit?.sha))
          head = branchInfo.commit.sha;
        treeBase = branchInfo.commit?.commit?.tree?.sha;
        return { ...result, branch, head };
      } catch (e) {
        if (![404, 409].includes(e.status)) throw e;
      }
    }
    const branches = await listBranches();
    const defaultBranch = branches.includes(preferred) ? preferred : "";
    if (discover) {
      const selected = branches.includes(branch)
        ? branch
        : defaultBranch || (branches.length === 1 ? branches[0] : "");
      branch = selected;
      return { ...result, branch: selected, branches, defaultBranch };
    }
    if (!branches.includes(branch))
      throw Error("所选分支不存在或已删除，请检查远端分支后重试");
    return { ...result, branch };
  }
  async function readFile(file, ref) {
    let f;
    try {
      f = await request(
        "/contents/" + file + "?ref=" + encodeURIComponent(ref),
        "GET",
        undefined,
        false,
        file,
      );
    } catch (e) {
      if (e.status === 404 && ref === branch) return null;
      throw e;
    }
    if (Array.isArray(f)) {
      if (file.startsWith("praxis-v3/") && !f.length) return null;
      if (f.length || !gitee)
        throw Error(file + " 返回目录列表，请检查同名目录");
      if (ref !== branch) throw Error("所选历史版本中没有进度文件");
      // Gitee can return 200 [] for a missing file. Never infer absence from an ambiguous listing.
      const root = await request("/contents?ref=" + encodeURIComponent(ref));
      if (!Array.isArray(root) || !root.length || root.some((x) => !x?.name))
        throw Error("无法确认远端文件状态，已停止写入");
      const entry = root.find((x) => x.name === file);
      if (entry)
        throw Error(
          entry.type === "dir"
            ? file + " 是目录，请检查仓库"
            : "远端已有 " + file + " 但未返回内容，已停止写入",
        );
      return null;
    }
    return decodeFile(f, file);
  }
  async function decodeFile(f, file) {
    if (!f?.sha || typeof f.sha !== "string") throw Error("远端文件缺少版本号");
    if (!/^[a-z0-9_-]+$/i.test(f.sha)) throw Error("远端文件版本无效");

    if (f.type && f.type !== "file") throw Error("文件类型异常，已停止写入");
    let content = f.content;
    if (!content && f.size !== 0 && gitee)
      content = (
        await request(
          "/git/blobs/" + encodeURIComponent(f.sha),
          "GET",
          undefined,
          false,
          file,
        )
      ).content;
    let text;
    if (content || f.size === 0) {
      const bytes = Uint8Array.from(atob(content || ""), (c) =>
        c.charCodeAt(0),
      );
      text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        bytes,
      );
    } else if (!gitee)
      text = await request(
        "/git/blobs/" + encodeURIComponent(f.sha),
        "GET",
        undefined,
        true,
        file,
      );
    else throw Error("远端文件内容缺失");
    return { sha: f.sha, text };
  }
  async function writeFile(file, text, sha, message) {
    const bytes = new TextEncoder().encode(text);
    let str = "";
    for (let i = 0; i < bytes.length; i += 8192)
      str += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const result = await request(
      "/contents/" + file,
      gitee && !sha ? "POST" : "PUT",
      { branch, content: btoa(str), sha, message },
      false,
      file,
    );
    if (!result.content?.sha) throw Error("未收到文件版本号，请重新检查远端");
    head = undefined;
    return result.content.sha;
  }
  // Only content-addressed files may be grouped. The manifest keeps its own SHA guard.
  async function batch(entries) {
    if (gitee || disableBatch || !head || entries.length < 5) return false;
    const sha = (x) => /^[0-9a-f]{40}$/i.test(x);
    const paths = new Set();
    for (const { file } of entries) {
      if (
        !/^praxis-v3\/(objects\/[a-f0-9]{2}\/[a-f0-9]{64}\.gz|media\/[a-f0-9]{2}\/[a-f0-9]{64}-\d+)\.txt$/.test(
          file,
        ) ||
        paths.has(file)
      )
        throw Error("批量上传路径异常");
      paths.add(file);
    }
    try {
      if (!sha(treeBase))
        treeBase = (await request("/git/commits/" + head)).tree?.sha;
      if (!sha(treeBase)) {
        disableBatch = true;
        return false;
      }
      const tree = await request(
        "/git/trees",
        "POST",
        {
          base_tree: treeBase,
          tree: entries.map(({ file, text }) => ({
            path: file,
            mode: "100644",
            type: "blob",
            content: text,
          })),
        },
        false,
        "题库分片",
      );
      if (!sha(tree.sha)) throw Error("未收到文件树版本号");
      const commit = await request(
        "/git/commits",
        "POST",
        {
          message: "批量保存 Praxis 题库资源",
          tree: tree.sha,
          parents: [head],
        },
        false,
        "题库资源",
      );
      if (!sha(commit.sha)) throw Error("未收到提交版本号");
      const updated = await request(
        "/git/refs/heads/" +
          branch.split("/").map(encodeURIComponent).join("/"),
        "PATCH",
        { sha: commit.sha, force: false },
        false,
        "题库资源",
      );
      if (updated.object?.sha !== commit.sha)
        throw Error("未确认分支版本，请重新同步");
      head = commit.sha;
      treeBase = tree.sha;
      if (stats) stats.batched = (stats.batched || 0) + entries.length;
      return true;
    } catch (e) {
      task.signal?.throwIfAborted();
      if (e.retryAfter || ![404, 405, 409, 413, 422].includes(e.status))
        throw e;
      disableBatch = true;
      return false;
    }
  }
  async function initialize(source, target) {
    if (!source) {
      // A new repository needs its first commit before it has any refs.
      branch = target;
      await writeFile(
        "praxis-v3/manifest.json",
        JSON.stringify({ schema: 3, blocks: [] }),
        undefined,
        "初始化 Praxis 学习数据",
      );
      return;
    }
    if (gitee)
      await request("/branches", "POST", { refs: source, branch_name: target });
    else {
      const base = await request("/branches/" + encodeURIComponent(source));
      if (!base.commit?.sha) throw Error("无法确定起始分支，请重新检查");
      await request("/git/refs", "POST", {
        ref: "refs/heads/" + target,
        sha: base.commit.sha,
      });
    }
  }
  return {
    batch,
    parallel: policy.parallel,
    initialize,
    check,
    read: (file) => policy.read(file, () => readFile(file, branch)),
    write: writeFile,
  };
}
function bytes(s) {
  return new TextEncoder().encode(s).length;
}
