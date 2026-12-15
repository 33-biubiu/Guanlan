(() => {
  "use strict";

  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const dash = "—";
  const headerRow = 5;
  const esc = value => String(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function column(n) {
    let name = "";
    while (n > 0) {
      name = String.fromCharCode(65 + (--n % 26)) + name;
      n = Math.floor(n / 26);
    }
    return name;
  }

  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    return n;
  });

  function zip(files) {
    const utf8 = new TextEncoder();
    const entries = Object.entries(files).map(([name, xml]) => {
      const bytes = utf8.encode(declaration + xml);
      let crc = 0xffffffff;
      for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
      return { name: utf8.encode(name), bytes, crc: crc ^ 0xffffffff };
    });
    const size = entries.reduce((n, e) => n + 30 + 46 + 2 * e.name.length + e.bytes.length, 22);
    if (size > 0xffffffff) throw new RangeError("记录过多，超出工作簿容量");
    const result = new Uint8Array(size);
    const view = new DataView(result.buffer);
    let pos = 0;
    const u16 = n => { view.setUint16(pos, n, true); pos += 2; };
    const u32 = n => { view.setUint32(pos, n, true); pos += 4; };
    const append = bytes => { result.set(bytes, pos); pos += bytes.length; };
    function header(entry) {
      u16(20); u16(0x800); u16(0); u16(0); u16(33);
      u32(entry.crc); u32(entry.bytes.length); u32(entry.bytes.length);
      u16(entry.name.length); u16(0);
    }
    for (const entry of entries) {
      entry.offset = pos;
      u32(0x04034b50); header(entry); append(entry.name); append(entry.bytes);
    }
    const directory = pos;
    for (const entry of entries) {
      u32(0x02014b50); u16(20); header(entry);
      u16(0); u16(0); u16(0); u32(0); u32(entry.offset); append(entry.name);
    }
    const length = pos - directory;
    u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length);
    u32(length); u32(directory); u16(0);
    return result;
  }

  const formats = ["yyyy-mm-dd hh:mm:ss", "#,##0.00;-#,##0.00;0.00",
    '"+"#,##0.00;-#,##0.00;0.00', '"+"#,##0.00%;-#,##0.00%;0.00%', "yyyy-mm-dd", "0.0%"];
  const styles = {};
  const xfs = [];
  function style(name, font = 0, fill = 0, format = 0, align = "left", border = 0) {
    styles[name] = xfs.length;
    xfs.push(`<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"
      applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment vertical="center" horizontal="${align}"/></xf>`);
  }
  style("default", 4);
  style("title", 1, 0, 0, "left", 1);
  style("caption", 2);
  style("note", 3);
  style("heading", 2, 2, 0, "center");
  style("time", 3, 0, 164, "right");
  style("progress", 2, 4, 169, "right");
  for (const [kind, fill] of [["plain", 0], ["tint", 3], ["total", 4]]) {
    const font = kind === "total" ? 2 : 0;
    style(kind + "Label", font, fill);
    style(kind + "Time", font, fill, 164, "right");
    style(kind + "Date", font, fill, 168, "right");
    style(kind + "Value", font, fill, 165, "right");
    style(kind + "Change", font, fill, 166, "right");
    style(kind + "Rate", font, fill, 167, "right");
  }
  function stylesXml() {
    const font = (color, size, emphasis = "") => `<font>${emphasis}<sz val="${size}"/>
      <color rgb="FF${color}"/><name val="Helvetica Neue"/><family val="2"/></font>`;
    return `<styleSheet xmlns="${main}">
      <numFmts count="${formats.length}">${formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join("")}</numFmts>
      <fonts count="5">${font("243849", 10)}${font("233B50", 14, "<b/>")}${font("233B50", 10, "<b/>")}${font("526A7C", 10)}${font("243849", 11)}</fonts>
      <fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
        ${["F2F2F2", "F5F8FA", "DDEDF3"].map(c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`).join("")}
      </fills>
      <borders count="2"><border/><border><bottom style="thin"><color rgb="FF336B87"/></bottom></border></borders>
      <cellStyleXfs count="1"><xf numFmtId="0" fontId="4" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>
      <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
      <dxfs count="2"><dxf><font><color rgb="FFBC3442"/></font></dxf><dxf><font><color rgb="FF007451"/></font></dxf></dxfs>
    </styleSheet>`;
  }

  function cell(address, style, value, formula) {
    const start = `<c r="${address}" s="${styles[style]}"`;
    if (value == null) return start + "/>";
    const text = typeof value === "string";
    if (text && !formula) {
      const literal = esc(value).replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_");
      return `${start} t="inlineStr"><is><t xml:space="preserve">${literal}</t></is></c>`;
    }
    return `${start} t="${text ? "str" : "n"}">${formula ? `<f>${esc(formula)}</f>` : ""}<v>${esc(value)}</v></c>`;
  }
  const row = (index, content, height = 14) =>
    `<row r="${index}" ht="${height}" customHeight="1">${content}</row>`;

  function headings(title, name, note, labels) {
    return [
      row(2, labels.map((_, i) => cell(column(i + 2) + 2, "title", i ? null : title)).join(""), 26),
      row(3, cell("B3", "caption", name) + cell("C3", "note", note), 19),
      row(headerRow, labels.map((label, i) => cell(column(i + 2) + headerRow, "heading", label)).join(""))
    ];
  }

  function sheet(widths, rows, last, changeRange, freeze = false, filter = false) {
    const cols = [2.83203125, ...widths].map((width, i) =>
      `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join("");
    const first = changeRange.split(":")[0];
    const conditional = [">", "<"].map((op, i) =>
      `<cfRule type="expression" dxfId="${i}" priority="${i + 1}"><formula>AND(COUNT(${first})=1,${first}${esc(op)}0)</formula></cfRule>`).join("");
    return `<worksheet xmlns="${main}">
      <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
      <dimension ref="B2:${column(widths.length + 1)}${last}"/>
      <sheetViews><sheetView showGridLines="0" workbookViewId="0">
        ${freeze ? `<pane xSplit="2" ySplit="${headerRow}" topLeftCell="C${headerRow + 1}" activePane="bottomRight" state="frozen"/>` : ""}
      </sheetView></sheetViews>
      <sheetFormatPr defaultRowHeight="15"/>
      <cols>${cols}</cols><sheetData>${rows.join("")}</sheetData>
      ${filter ? `<autoFilter ref="B${headerRow}:${column(widths.length + 1)}${last}"/>` : ""}
      <conditionalFormatting sqref="${changeRange}">${conditional}</conditionalFormatting>
      <pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.1" footer="0.1"/>
      <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
    </worksheet>`;
  }

  function change(previous, current) {
    if (previous == null || current == null) return { delta: dash, rate: dash };
    const delta = (Math.round(current * 100) - Math.round(previous * 100)) / 100;
    return { delta, rate: previous === 0 ? dash : delta / previous };
  }

  function movements(kind, previous, current, before, after, deltaCell, rateCell) {
    const { delta, rate } = change(previous, current);
    const comparable = delta !== dash;
    return cell(deltaCell, kind + "Change", delta, comparable && `ROUND(${after}-${before},2)`) +
      cell(rateCell, kind + "Rate", rate, comparable && `IF(${before}=0,"—",${deltaCell}/${before})`);
  }

  function historySheet(records, categories) {
    const labels = ["记录时间（北京时间）", "家庭总额", "较上次增减", "变动幅度", ...categories.map(c => c.name)];
    const rows = headings("家庭资产记录", "全部历史", "单位为人民币元。增减含存取及转账，不代表投资收益。", labels);
    const end = column(labels.length + 1);
    records.forEach(({ time, total, values }, i) => {
      const n = headerRow + i + 1;
      const kind = i % 2 ? "tint" : "plain";
      const sum = [...values.values()].reduce((s, v) => s + Math.round(v * 100), 0);
      const formula = values.size && sum === Math.round(total * 100) && `ROUND(SUM(F${n}:${end}${n}),2)`;
      rows.push(row(n, cell("B" + n, kind + "Time", time) + cell("C" + n, "totalValue", total, formula) +
        movements(kind, records[i - 1]?.total, total, "C" + (n - 1), "C" + n, "D" + n, "E" + n) +
        categories.map(c => cell(c.col + n, kind + "Value", values.get(c.key))).join("")));
    });
    const last = headerRow + records.length;
    const widths = [28, 21, 21, 18, ...categories.map(c => c.width)];
    return sheet(widths, rows, last, `D6:E${last}`, true);
  }

  function comparisonSheet(records, categories) {
    const current = records[records.length - 1];
    const prior = records[records.length - 2];
    const n = headerRow + records.length;
    const rows = headings("家庭资产变动", "近期对比", "金额单位为人民币元，时间为北京时间。",
      ["项目", "上次记录", "本次记录", "增减金额", "变动幅度"]);
    const link = (address, style, value, source) =>
      cell(address, style, value ?? dash, value != null && `'全部历史'!${source}`);
    rows.push(row(6, cell("B6", "note", "记录时间") +
      link("C6", "time", prior?.time, "B" + (n - 1)) + link("D6", "time", current.time, "B" + n), 21));
    const { delta, rate } = change(prior?.total, current.total);
    rows.push(row(7, cell("B7", "totalLabel", "家庭总额") +
      link("C7", "totalValue", prior?.total, "C" + (n - 1)) + link("D7", "totalValue", current.total, "C" + n) +
      link("E7", "totalChange", delta, "D" + n) + link("F7", "totalRate", rate, "E" + n)));

    const recent = categories.filter(c => current.values.has(c.key) || prior?.values.has(c.key));
    recent.forEach(({ key, name, col }, i) => {
      const r = i + 8;
      const kind = i % 2 ? "tint" : "plain";
      const previous = prior?.values.get(key);
      const amount = current.values.get(key);
      rows.push(row(r, cell("B" + r, kind + "Label", name) +
        link("C" + r, kind + "Value", previous, col + (n - 1)) +
        link("D" + r, kind + "Value", amount, col + n) +
        movements(kind, previous, amount, "C" + r, "D" + r, "E" + r, "F" + r)));
    });
    const end = recent.length + 7;
    rows.push(row(end + 2, cell("B" + (end + 2), "note", "金额变化包含存款、取款和转账，不代表投资收益。"), 18));
    rows.push(row(end + 3, cell("B" + (end + 3), "note", prior
      ? "缺少可比记录时用「—」表示。上次金额为零时不计算变动幅度。"
      : "这是首次记录。下次记录后可查看增减金额和变动幅度。"), 18));
    return sheet([Math.max(23, ...recent.map(c => c.width)), 27, 27, 21, 18], rows, end + 3, `E7:F${end}`);
  }

  const excelTime = timestamp => 25569 + (Math.floor(timestamp / 1000) + 8 * 3600) / 86400;

  function growthSheet(g, at) {
    const rows = headings(`${g.year} 年家庭资产增长来源`, "截至最新保存", "人民币元",
      ["统计项目", "金额 / 进度", "统计口径 · 北京时间 " + window.WealthHistory.clock(at)]);
    function item(n, name, value, note, formula, total = false, format = "Change") {
      const kind = total ? "total" : n % 2 ? "tint" : "plain";
      rows.push(row(n, cell("B"+n, kind+"Label", name) +
        cell("C"+n, format === "Rate" ? "progress" : kind+format, value, formula) +
        cell("D"+n, kind+"Label", note), 21));
    }
    item(6, "期初基准", g.opening, window.WealthHistory.clock(g.basisAt) + " 的已知资产，加上往年补记。", null, false, "Value");
    item(7, "期末资产", g.closing, "截至本次保存的家庭资产合计。", null, false, "Value");
    item(8, "资产合计变动", g.assetChange, "期末资产减去期初基准。", "ROUND(C7-C6,2)", true);
    item(9, "新资金流入", g.inflow, "从储蓄范围外的账户转入储蓄账户，计入新增资金。", null, false, "Value");
    item(10, "取用", g.outflow, "从储蓄账户转出到储蓄范围外，计入取用，按正数列示。", null, false, "Value");
    item(11, "新增净储蓄", g.net, "新资金流入减去取用，内部转账不计新增。", "ROUND(C9-C10,2)", true);
    item(12, "投资收益", g.income, "仅统计已确认的利息及其他投资损益。");
    item(13, "已确认净增长", g.change, "新增净储蓄与已确认投资收益之和。", "ROUND(C11+C12,2)", true);
    item(14, "余额校准", g.adjustment, "核对余额时录入的修正。");
    item(15, "范围调整", g.scope, "计入家庭资产的范围变化。");
    item(16, "调整后资产增长", g.adjustedChange, "资产合计变动扣除余额校准和范围调整。", "ROUND(C8-C14-C15,2)", true);
    item(17, "未归因差额", g.unattributed, "调整后资产增长减去已确认净增长，可能含估值变化或未记流水。", "ROUND(C16-C13,2)");
    item(18, "内部转账", g.transfer, "仅供核对。转账本金不计入净储蓄或投资收益。", null, false, "Value");
    item(19, "年度攒钱目标", g.goal || dash, "按本次保存时设置的年度目标计算。", null, false, "Value");
    item(20, "目标进度", g.goal ? Math.max(0, g.net/g.goal) : dash,
      "按新增净储蓄计算。净取用时进度记为零，未设置目标时显示横线。",
      'IF(AND(ISNUMBER(C19),C19>0),MAX(0,C11/C19),"—")', true, "Rate");
    item(21, "其中 · 往年补记", g.carried, "本年登记、业务日期在往年的资产变动，已计入期初基准。");
    return sheet([28, 23, 85], rows, 21, "C8:C8 C11:C17", true);
  }

  function flowSheet(flows, asOf) {
    const labels = ["业务日期", "登记时间（北京时间）", "流水类型", "转出账户", "转入账户", "业务金额",
      "新资金流入", "取用", "投资收益", "余额校准", "范围调整", "资产合计变动", "变动前资产", "变动后资产", "状态", "备注", "流水编号", "撤销原编号"];
    const rows = headings("家庭资金流水", "截至最新保存",
      "按登记顺序列示，年度按业务日期统计。原笔和撤销笔均保留，按带符号的分项汇总。金额单位为人民币元。", labels);
    const reversed = new Set(flows.filter(f => f.undoOf).map(f => f.undoOf));
    flows.forEach((f, i) => {
      const n = headerRow + i + 1, kind = i % 2 ? "tint" : "plain";
      const verified = f.verifiedAt && Date.parse(f.verifiedAt)<=Date.parse(asOf);
      const status = f.meta?.auto ? (verified ? "已核实" : "计划预记") : "已登记";
      const values = [
        ["Date", 25569 + Date.parse(f.date)/86400000], ["Time", excelTime(Date.parse(f.at))],
        ["Label", f.meta?.auto?"定投自动记账":window.Flows?.label(f.type) || f.type], ["Label", f.fromName || dash], ["Label", f.toName || dash],
        ["Value", f.amount], ["Value", f.income], ["Value", f.expense], ["Change", f.earnings],
        ["Change", f.adjustment], ["Change", f.scope], ["Change", f.delta],
        ["Value", f.assetsBefore], ["Value", f.assetsAfter],
        ["Label", f.undoOf ? "撤销记录" : reversed.has(f.id) ? "已撤销" : status],
        ["Label", f.note || ""], ["Label", f.id], ["Label", f.undoOf || ""]
      ];
      rows.push(row(n, values.map(([format, value], j) => cell(column(j+2)+n, kind+format, value)).join(""), 19));
    });
    if (!flows.length) rows.push(row(6, cell("B6", "note", "暂无资金流水"), 20));
    const end = Math.max(6, headerRow + flows.length);
    return sheet([18, 27, 23, 31, 31, 19, 19, 18, 18, 18, 18, 21, 21, 21, 15, 44, 40, 40], rows, end, "J6:M"+end, true, !!flows.length);
  }

  function themeXml() {
    const colors = { dk1: "243849", lt1: "FFFFFF", dk2: "233B50", lt2: "F5F8FA",
      accent1: "336B87", accent2: "DDEDF3", accent3: "007451", accent4: "BC3442",
      accent5: "526A7C", accent6: "EFBC76", hlink: "20659F", folHlink: "62568E" };
    const palette = Object.entries(colors).map(([tag, rgb]) =>
      `<a:${tag}><a:srgbClr val="${rgb}"/></a:${tag}>`).join("");
    const fonts = '<a:latin typeface="Helvetica Neue"/><a:ea typeface=""/><a:cs typeface=""/>';
    const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
    return `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="家庭资产">
      <a:themeElements><a:clrScheme name="石蓝">${palette}</a:clrScheme>
        <a:fontScheme name="Helvetica Neue"><a:majorFont>${fonts}</a:majorFont><a:minorFont>${fonts}</a:minorFont></a:fontScheme>
        <a:fmtScheme name="简洁"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst>
          <a:lnStyleLst>${[6350, 12700, 19050].map(w => `<a:ln w="${w}">${fill}</a:ln>`).join("")}</a:lnStyleLst>
          <a:effectStyleLst>${"<a:effectStyle><a:effectLst/></a:effectStyle>".repeat(3)}</a:effectStyleLst>
          <a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst>
        </a:fmtScheme>
      </a:themeElements></a:theme>`;
  }

  function packageSheets(sheets) {
    const relations = entries => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      ${entries.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${rel}/${type}" Target="${target}"/>`).join("")}
    </Relationships>`;
    const type = "application/vnd.openxmlformats-officedocument.spreadsheetml";
    return zip({
      "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/>
        <Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>
        <Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
        ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="${type}.worksheet+xml"/>`).join("")}
      </Types>`,
      "_rels/.rels": relations([["officeDocument", "xl/workbook.xml"]]),
      "xl/workbook.xml": `<workbook xmlns="${main}" xmlns:r="${rel}">
        <bookViews><workbookView activeTab="0"/></bookViews>
        <sheets>${sheets.map(([name], i) => `<sheet name="${name}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets>
        <definedNames><definedName name="_xlnm.Print_Titles" localSheetId="1">'全部历史'!$1:$${headerRow}</definedName></definedNames>
        <calcPr calcId="191029" calcMode="autoNoTable" fullCalcOnLoad="1" iterate="1" iterateCount="100" iterateDelta="0.001"/>
      </workbook>`,
      "xl/_rels/workbook.xml.rels": relations([...sheets.map((_, i) => ["worksheet", `worksheets/sheet${i+1}.xml`]), ["styles", "styles.xml"], ["theme", "theme/theme1.xml"]]),
      "xl/theme/theme1.xml": themeXml(),
      "xl/styles.xml": stylesXml(),
      ...Object.fromEntries(sheets.map(([,xml], i) => [`xl/worksheets/sheet${i+1}.xml`, xml]))
    });
  }

  function build(history, state = {}) {
    if (!Array.isArray(history) || !history.length) throw new Error("请先保存一条资产记录");
    if (history.length > 1048576 - headerRow) throw new RangeError("记录数超过 Excel 行数上限");
    const names = new Map();
    const records = history.map(({ at, total, items }) => {
      const timestamp = Date.parse(at);
      if (!Number.isFinite(timestamp) || !Number.isFinite(total)) throw new Error("请检查记录时间和家庭总额");
      const values = new Map();
      for (const { key, name, value } of items) {
        if (key == null || values.has(key) || !Number.isFinite(value)) throw new Error("请检查资产分类及金额");
        names.set(key, String(name ?? key));
        values.set(key, value);
      }
      const time = excelTime(timestamp);
      return { time, total, values };
    });
    if (names.size > 16384 - 5) throw new RangeError("分类数超过 Excel 列数上限");
    const categories = Array.from(names, ([key, name], i) => ({
      key, name, col: column(i + 6), width: Math.min(80, Math.max(19, name.length * 2.2 + 4))
    }));
    const sheets = [["近期对比", comparisonSheet(records, categories)], ["全部历史", historySheet(records, categories)]];
    const H = window.WealthHistory;
    if (H?.growth) {
      const snap = history.at(-1), flows = H.through(state, snap);
      if (flows.length > 1048576 - headerRow) throw new RangeError("资金流水超过 Excel 行数上限");
      const snapshot = {flows, wealthHistory: history};
      if (Date.parse(state.flowBaseline?.at) <= Date.parse(snap.at)) snapshot.flowBaseline = state.flowBaseline;
      const g = H.growth(snapshot, snap.at, snap.total);
      g.goal = snap.savingsGoal || 0;
      sheets.push(["增长来源", growthSheet(g, snap.at)], ["资金流水", flowSheet(flows, snap.at)]);
    }
    return packageSheets(sheets);
  }

  window.WealthXlsx = Object.freeze({ build });
})();
