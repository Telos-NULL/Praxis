export const imagePattern = /\[\[图:([0-9a-f]{64})\]\]/g;
export const tag = (h) => "[[图:" + h + "]]";
export const refs = (text) =>
  Array.from(String(text ?? "").matchAll(imagePattern), (m) => m[1]);
export function ids(qs) {
  const out = new Set();
  for (const q of qs)
    for (const field of [q.t, ...q.o, q.a, q.ax, q.x])
      for (const id of refs(field)) out.add(id);
  return [...out];
}
export const digest = async (data) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
export function mime(b) {
  if (b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71)
    return "image/png";
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "image/jpeg";
  if (
    String.fromCharCode(...b.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...b.slice(8, 12)) === "WEBP"
  )
    return "image/webp";
  throw Error("仅支持 PNG、JPEG、WebP 图片，请转换格式后导入");
}
export async function imageBlob(bytes) {
  if (bytes.length > 24 * 1024 * 1024)
    throw Error("单图超过 24 MB，请压缩后导入");
  return new Blob([bytes], { type: mime(bytes) });
}
export function checkPackage(z) {
  const entries = Object.values(z.files);
  if (
    entries.length > 15000 ||
    entries.reduce((n, f) => n + (f._data?.uncompressedSize || 0), 0) > 512e6
  )
    throw Error("解压体积或文件数量超限，请拆分导入");
}
export async function packageBank(Zip, meta, qs, media) {
  const z = new Zip();
  z.file("bank.json", JSON.stringify({ format: "praxis-bank/1", meta, qs }));
  for (const h of ids(qs)) z.file("media/" + h, await media[h].arrayBuffer());
  return z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
