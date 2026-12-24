import Zip from "./zip.js";
export const kinds = ["单选题", "多选题", "判断题", "填空题", "简答题"],
  ABC = "ABCDEFGH",
  levels = ["简单", "中等", "困难"];
const cols = [
  "题号",
  "章节",
  "题型",
  "题目",
  ...[...ABC].map((x) => "选项" + x),
  "答案",
  "解析",
  "难度",
  "标签",
  "题目ID",
  "错误原因",
];
export const fields = [
  "题库名称",
  "题库简称",
  "题库分类",
  "题库描述",
  "题库版本",
  "作者",
  "备注",
  "题库ID",
  "模板版本",
];
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
  rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export async function workbook(meta = [], rows = []) {
  const z = new Zip(),
    names = ["使用说明", "题库信息", "题目数据"];
  const links = (arr) =>
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    arr
      .map(
        ([type, target], i) =>
          '<Relationship Id="rId' +
          (i + 1) +
          '" Type="' +
          rel +
          "/" +
          type +
          '" Target="' +
          target +
          '"/>',
      )
      .join("") +
    "</Relationships>";
  z.file("_rels/.rels", links([["officeDocument", "xl/workbook.xml"]]));
  z.file(
    "xl/_rels/workbook.xml.rels",
    links([
      ...names.map((_, i) => [
        "worksheet",
        "worksheets/sheet" + (i + 1) + ".xml",
      ]),
      ["styles", "styles.xml"],
    ]),
  );
  z.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      [
        "workbook",
        "styles",
        "worksheets/sheet1",
        "worksheets/sheet2",
        "worksheets/sheet3",
      ]
        .map(
          (p, i) =>
            '<Override PartName="/xl/' +
            p +
            '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.' +
            (i === 0 ? "sheet.main" : i === 1 ? "styles" : "worksheet") +
            '+xml"/>',
        )
        .join("") +
      "</Types>",
  );
  z.file(
    "xl/workbook.xml",
    '<workbook xmlns="' +
      main +
      '" xmlns:r="' +
      rel +
      '"><sheets>' +
      names
        .map(
          (n, i) =>
            '<sheet name="' +
            n +
            '" sheetId="' +
            (i + 1) +
            '" r:id="rId' +
            (i + 1) +
            '"/>',
        )
        .join("") +
      "</sheets></workbook>",
  );
  z.file(
    "xl/styles.xml",
    '<styleSheet xmlns="' +
      main +
      '"><fonts count="2"><font><sz val="11"/><name val="Microsoft YaHei"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei"/></font></fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      ["166458", "254361", "EDF7F5"]
        .map(
          (c) =>
            '<fill><patternFill patternType="solid"><fgColor rgb="FF' +
            c +
            '"/><bgColor indexed="64"/></patternFill></fill>',
        )
        .join("") +
      '</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">' +
      [0, 2, 3, 4]
        .map(
          (f) =>
            '<xf xfId="0" borderId="0" numFmtId="49" fontId="' +
            (f === 2 || f === 3 ? 1 : 0) +
            '" fillId="' +
            f +
            '" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>',
        )
        .join("") +
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
  );
  function sheet(n, widths, data, tail = "") {
    z.file(
      "xl/worksheets/sheet" + n + ".xml",
      '<worksheet xmlns="' +
        main +
        '"><sheetViews><sheetView workbookViewId="0" showGridLines="' +
        (n === 3 ? 1 : 0) +
        '"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="26"/><cols>' +
        widths
          .map(
            (w, i) =>
              '<col min="' +
              (i + 1) +
              '" max="' +
              (i + 1) +
              '" width="' +
              w +
              '" customWidth="1" style="0" ' +
              (i === 16 ? 'hidden="1"' : "") +
              "/>",
          )
          .join("") +
        "</cols><sheetData>" +
        data
          .map(
            (row, i) =>
              '<row r="' +
              (i + 1) +
              '" ' +
              (n === 2 && i >= 8 ? 'hidden="1"' : "") +
              ' ht="' +
              (n === 1 ? 44 : 32) +
              '" customHeight="1">' +
              row
                .map(
                  (v, j) =>
                    '<c r="' +
                    String.fromCharCode(65 + j) +
                    (i + 1) +
                    '" t="inlineStr" s="' +
                    (!i
                      ? n === 3 && [2, 3, 12].includes(j)
                        ? 1
                        : 2
                      : i % 2
                        ? 3
                        : 0) +
                    '"><is><t xml:space="preserve">' +
                    esc(v) +
                    "</t></is></c>",
                )
                .join("") +
              "</row>",
          )
          .join("") +
        "</sheetData>" +
        tail +
        "</worksheet>",
    );
  }
  sheet(
    1,
    [25, 92],
    [
      ["Praxis   /   01", "题库制作指南     ·     模板 v1"],
      ["01   填写信息", "切换到「题库信息」，在 B2 填写名称，其他信息可选。"],
      [
        "02   录入题目",
        "在「题目数据」从第 2 行开始，每行一题。绿色表头必填，选择题至少填 A、B。",
      ],
      [
        "03   上传",
        "保存为 .xlsx，在 Praxis 选择导入。请保留工作表顺序和表头，公式请粘贴为值。",
      ],
      ["单选题", "题目  2 + 3 = ？     选项 A 填 4，B 填 5，答案填 B。"],
      ["多选题", "题目  哪些是偶数？    A 填 2，B 填 3，C 填 4，答案填 AC。"],
      [
        "判断题",
        "题目  3 是偶数。    答案填 错误。判断、填空和简答题均无需选项。",
      ],
      [
        "填空题",
        "题目  中国和日本的首都分别是____和____。    答案填 北京｜北京市；东京。",
      ],
      ["简答题", "填写完整参考答案，作答后对照答案自评。"],
      [
        "更新题库",
        "从网页导出后修改。移动题目时请移动整行，保留隐藏 ID。章节留空归入默认章节。",
      ],
      [
        "常见错误",
        "检查答案是否对应有效选项，题号是否重复。难度可下拉选择，标签用逗号隔开。",
      ],
    ],
  );
  sheet(
    2,
    [25, 75],
    [
      ["项目", "填写内容"],
      ...fields.map((v, i) => [v, i === 8 ? "1" : meta[i] || ""]),
    ],
  );
  sheet(
    3,
    [12, 20, 15, 54, ...Array(8).fill(22), 28, 45, 14, 20, 40, 38],
    [cols, ...rows],
    '<autoFilter ref="A1:R' +
      Math.max(2, rows.length + 1) +
      '"/><dataValidations count="2">' +
      [kinds, levels]
        .map(
          (a, i) =>
            '<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="' +
            (i ? "O2:O1048576" : "C2:C1048576") +
            '"><formula1>"' +
            a.join(",") +
            '"</formula1></dataValidation>',
        )
        .join("") +
      "</dataValidations>",
  );
  return z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
