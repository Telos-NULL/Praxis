import { exportDrawings } from "./excelImages.js";
import Zip from "./zip.js";
export const kinds = ["单选题", "多选题", "判断题", "填空题", "简答题"],
  ABC = "ABCDEFGH";
const cols = [
  "题号",
  "分组",
  "题型",
  "题目",
  ...[...ABC].map((x) => "选项" + x),
  "答案",
  "解析",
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
  "分组名称",
];
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
  rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export async function workbook(
  meta = [],
  rows = [],
  media = {},
  questions = [],
) {
  const z = new Zip(),
    names = ["使用说明", "题库信息", "题目数据", "分组管理"];
  rows = rows.map((r) => [...r]);
  const notes = questions.some((q) => typeof q.personal === "string");
  const heights = await exportDrawings(z, rows, media);
  const groups = [
    ...new Set([...(meta[10] || []), ...rows.map((r) => r[1])].filter(Boolean)),
  ];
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
        "worksheets/sheet4",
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
      (heights.size
        ? '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="webp" ContentType="image/webp"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>'
        : "") +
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
      '</sheets><definedNames><definedName name="PraxisGroups">分组管理!$B$2:$B$10001</definedName></definedNames></workbook>',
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
            '" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
        )
        .join("") +
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="1"><dxf><font><color rgb="FFAA452F"/></font><fill><patternFill patternType="solid"><bgColor rgb="FFFFE5DC"/></patternFill></fill></dxf></dxfs></styleSheet>',
  );
  function sheet(n, widths, data, tail = "") {
    z.file(
      "xl/worksheets/sheet" + n + ".xml",
      '<worksheet xmlns="' +
        main +
        '"><sheetViews><sheetView workbookViewId="0" showGridLines="' +
        (n === 3 ? 1 : 0) +
        '"><pane xSplit="' +
        (n === 3 ? 3 : 1) +
        '" ySplit="1" topLeftCell="' +
        (n === 3 ? "D2" : "B2") +
        '" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="26"/><cols>' +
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
              (n === 3 && i >= 8 && i <= 11
                ? 'hidden="1" outlineLevel="1"'
                : n === 3 && i === 14
                  ? 'hidden="1"'
                  : "") +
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
              (n === 2 && (i === 8 || i === 9) ? 'hidden="1"' : "") +
              ' ht="' +
              (n === 3 && heights.has(i) ? heights.get(i) : n === 1 ? 44 : 32) +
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
      ["Praxis   /   01", "题库制作指南     ·     模板 v3"],
      ["01   填写信息", "切换到「题库信息」，在 B2 填写名称，其他信息可选。"],
      [
        "02   录入题目",
        "在「题目数据」从第 2 行开始，每行一题。绿色表头必填，选择题从 A 开始连续填 2～8 项，解析可留空。",
      ],
      [
        "03   上传",
        "保存为 .xlsx，在 Praxis 选择导入。请保留工作表名称和表头，公式请粘贴为值。",
      ],
      [
        "04   图片",
        "将 PNG 或 JPG 插入题目、选项、答案或解析单元格。浮动图左上角对准对应单元格，适当拉高行。导入时核对图片位置。",
      ],
      [
        "05   图片题示例",
        "简答题可只在 D2 插入题目截图、M2 插入解答图片。选择题在 E～L 放图片，M 仍填正确字母。填空题保留文字答案。",
      ],
      [
        "06   分组",
        "题库信息 B11 可选或输入单元、专题等名称。直接填分组，或在分组管理预设顺序和空分组。展开 I～L 使用选项 E～H。",
      ],
      [
        "07   重新导入",
        "移动时请移动整行和对应图片，保留图文位置标记。过长图文建议使用 .praxis 文件分享。",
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
        "从网页导出后修改。移动题目时请移动整行。分组留空归入未分组。",
      ],
      [
        "常见错误",
        "检查答案是否对应有效选项，题号是否重复。单选题可只填 A、B、C 三项。",
      ],
    ],
  );
  sheet(
    2,
    [25, 75],
    [
      ["项目", "填写内容"],
      ...fields.map((v, i) => [
        v,
        i === 8 ? "3" : i === 9 ? meta[i] || "章节" : meta[i] || "",
      ]),
    ],
    '<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="B11"><formula1>"章节,单元,专题,知识点,课时,年份,模块"</formula1></dataValidation></dataValidations>',
  );
  const rules = [
    ["A2:A100001", 'AND(A2&lt;&gt;"",COUNTIF($A$2:$A$100001,A2)&gt;1)'],
    ["C2:C100001", 'AND(C2="",COUNTA(A2:B2,D2:N2)&gt;0)'],
    [
      "M2:M100001",
      'AND(OR(C2="单选题",C2="多选题"),OR(M2="",AND(C2="单选题",ISERROR(FIND(UPPER(M2),"ABCDEFGH")))))',
    ],
  ]
    .map(
      ([range, formula], i) =>
        '<conditionalFormatting sqref="' +
        range +
        '"><cfRule type="expression" dxfId="0" priority="' +
        (i + 1) +
        '"><formula>' +
        formula +
        "</formula></cfRule></conditionalFormatting>",
    )
    .join("");
  sheet(
    3,
    [12, 20, 15, 54, ...Array(8).fill(22), 28, 45, 16, ...(notes ? [42] : [])],
    [
      [...cols, "内部标识", ...(notes ? ["个人备注"] : [])],
      ...rows.map((r, i) => [
        ...Array.from({ length: 14 }, (_, j) => r[j] || ""),
        questions[i]?.id || "",
        ...(notes ? [questions[i]?.personal || ""] : []),
      ]),
    ],
    '<autoFilter ref="A1:' +
      (notes ? "P" : "N") +
      Math.max(2, rows.length + 1) +
      '"/>' +
      rules +
      '<dataValidations count="2"><dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="B2:B100001"><formula1>PraxisGroups</formula1></dataValidation><dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="C2:C100001"><formula1>"' +
      kinds.join(",") +
      '"</formula1></dataValidation></dataValidations>' +
      (heights.size ? '<drawing xmlns:r="' + rel + '" r:id="rId1"/>' : ""),
  );
  sheet(
    4,
    [14, 44, 68],
    [
      ["排序", "分组名称", "分组说明"],
      ...groups.map((g, i) => [String(i + 1), g, meta[11]?.[g] || ""]),
    ],
  );
  return z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
