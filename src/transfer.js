import { seal, unlock } from "./vault.js";
import { detect, repoUrl } from "./sync/platform.js";
const prefix = "PRAXIS-T1.";
function validate(data) {
  const {
    repo,
    branch,
    identity,
    token,
    created,
    expires,
    auto,
    public: visible,
  } = data;
  const platform = detect(repo);
  if (
    !platform ||
    repoUrl(platform, repo) !== repo ||
    typeof branch !== "string" ||
    !branch ||
    typeof token !== "string" ||
    !token.trim() ||
    typeof identity !== "string" ||
    !identity.startsWith(platform + "/") ||
    !identity.endsWith("/" + branch) ||
    typeof auto !== "boolean" ||
    typeof visible !== "boolean" ||
    !Number.isSafeInteger(created) ||
    !Number.isSafeInteger(expires) ||
    expires <= created
  )
    throw Error("密令信息无效");
  if (Date.now() > expires) throw Error("密令已超过应用有效期，请重新生成");
  return data;
}
export async function createTransfer(info, token, auto, password, hours) {
  if (password.trim().length < 12)
    throw Error("请设置至少 12 个字符的转移密码");
  const { repo, branch, identity, public: visible } = info;
  const created = Date.now();
  const data = validate({
    repo,
    branch,
    identity,
    public: visible,
    token,
    auto,
    created,
    expires: created + hours * 3600000,
  });
  const { vault } = await seal(
    JSON.stringify(data),
    password,
    prefix,
    "password",
  );
  const bytes = [...vault.salt, ...vault.iv, ...new Uint8Array(vault.bytes)];
  if (bytes.length > 12000) throw Error("凭据长度超出限制");
  return (
    prefix +
    btoa(String.fromCharCode(...bytes))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "")
  );
}
export async function readTransfer(input, password) {
  const code = input.trim();
  if (
    !code.startsWith(prefix) ||
    code.length > 16100 ||
    !/^[-_a-zA-Z0-9]{60,}$/.test(code.slice(prefix.length))
  )
    throw Error("请检查密令格式和版本");
  let data;
  try {
    const body = code
      .slice(prefix.length)
      .replaceAll("-", "+")
      .replaceAll("_", "/");
    const raw = atob(body);
    if (btoa(raw).replace(/=+$/, "") !== body) throw Error();
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    data = JSON.parse(
      await unlock(
        {
          mode: "password",
          salt: bytes.slice(0, 16),
          iv: bytes.slice(16, 28),
          bytes: bytes.slice(28),
        },
        password,
        prefix,
      ),
    );
  } catch {
    throw Error("密码错误或密令已损坏");
  }
  return validate(data);
}
