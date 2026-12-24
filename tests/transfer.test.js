import { test } from "node:test";
import assert from "node:assert/strict";
import { createTransfer, readTransfer } from "../src/transfer.js";
const info = {
  repo: "https://github.com/sample/practice",
  identity: "github/42/main",
  branch: "main",
  public: false,
};
const secret = "github_pat_mockOnly",
  password = "not-a-real-password";
test("密令随机性、解密、错误密码、篡改、版本和过期处理", async () => {
  const issue = () => createTransfer(info, secret, true, password, 1);
  const a = await issue(),
    b = await issue();
  assert.notEqual(a, b);
  assert.ok(!a.includes(secret));
  const data = await readTransfer(a, password);
  assert.equal(data.token, secret);
  assert.equal(data.identity, info.identity);
  await assert.rejects(readTransfer(a, "incorrect"), /密码错误/);
  await assert.rejects(
    readTransfer(
      a.slice(0, 60) + (a[60] === "a" ? "b" : "a") + a.slice(61),
      password,
    ),
    /损坏/,
  );
  await assert.rejects(readTransfer("invalid", password), /格式/);
  await assert.rejects(
    createTransfer(
      { ...info, repo: "https://example.org/sample/practice" },
      secret,
      true,
      password,
      1,
    ),
  );
  const now = Date.now;
  try {
    Date.now = () => data.expires + 1;
    await assert.rejects(readTransfer(a, password), /有效期/);
  } finally {
    Date.now = now;
  }
});
