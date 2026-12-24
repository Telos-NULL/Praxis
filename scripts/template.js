import { writeFile } from "node:fs/promises";
import { workbook } from "../src/book.js";
await writeFile(
  new URL("../public/Praxis_题库导入模板.xlsx", import.meta.url),
  await workbook(),
);
