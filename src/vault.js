// The passphrase and the decrypted token never enter the progress file.
const encoder = new TextEncoder();
async function derive(passphrase, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(token, passphrase, identity, mode) {
  if (!token.trim() || !identity) throw Error("请先验证仓库和令牌");
  if (mode === "password" && passphrase.length < 10)
    throw Error("本地密码至少 10 个字符");
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const key =
    mode === "password"
      ? await derive(passphrase, salt)
      : await crypto.subtle.generateKey(
          { name: "AES-GCM", length: 256 },
          false,
          ["encrypt", "decrypt"],
        );
  const bytes = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(identity) },
    key,
    encoder.encode(token.trim()),
  );
  return {
    vault: { mode, iv, salt, bytes },
    key: mode === "device" ? key : null,
  };
}
export async function unlock(vault, passphrase, identity, key) {
  try {
    const legacy = !vault.mode;
    if (vault.mode !== "device")
      key = await derive(passphrase, new Uint8Array(vault.salt));
    const data = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: new Uint8Array(vault.iv),
        additionalData: legacy ? undefined : encoder.encode(identity),
      },
      key,
      new Uint8Array(vault.bytes),
    );
    return new TextDecoder().decode(data);
  } catch {
    throw Error(
      vault.mode === "device"
        ? "设备密钥不可用，请重新输入令牌"
        : "本地密码错误或凭据已损坏",
    );
  }
}
