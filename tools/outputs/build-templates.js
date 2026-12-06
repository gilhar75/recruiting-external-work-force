/**
 * Builds the CLEAN output templates in <project>/templates from the original sample documents.
 *
 *   node tools/outputs/build-templates.js "<letter.docx>" "<placement-form.xlsx>"
 *
 * The originals are READ-ONLY inputs (read into memory; never written or modified). They are filled samples that contain
 * real candidate / officer data, so every real value is replaced by a {{placeholder}} token here, structurally (by
 * position in the document), without keeping any real text in this script. Layout, fonts, RTL settings, tables
 * and content controls of the originals are preserved.
 *
 * Deviations from the originals (all deliberate, listed in README):
 *  - xlsx: price columns/rows removed (hourly rate, weighted score incl. price, minimal price, price weight) - not part of the process.
 *  - xlsx: sample candidate rows reduced to ONE repeatable row (cloned at generation); conditional formatting of the
 *    sample ("unique values" red highlight) dropped; signature cell kept in the wide remarks column.
 *  - xlsx: columns D:H (scores) widened to 11 so the headers do not break mid-word; signature date has explicit dd/mm/yyyy format.
 *  - xlsx: landscape + fit to one page wide (the original is split across two pages when printed / exported to PDF).
 *  - xlsx: printer settings, calcChain, absolute path of the original file, author names removed.
 *  - docx: author / last-modified metadata and the cached file name in the (unused) first-page footer blanked.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const JSZip = require("jszip");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(ROOT, "templates");
const HEB = /[֐-׿]/;

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unesc = s => String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/* ------------------------------------------------------------------ DOCX */

/** Replaces the content of a paragraph segment by one run holding `token`, keeping pPr and the run formatting. */
function setParagraphToken(seg, token) {
  const open = seg.match(/^<w:p\b[^>]*>/);
  if (!open) { throw new Error("segment is not a paragraph start: " + seg.slice(0, 60)); }
  const endIdx = seg.indexOf("</w:p>");
  if (endIdx < 0) { throw new Error("paragraph end not found"); }
  const inner = seg.slice(open[0].length, endIdx);
  const pPrM = inner.match(/^<w:pPr>.*?<\/w:pPr>/s);
  const pPr = pPrM ? pPrM[0] : "";
  const runs = [...inner.matchAll(/<w:r\b[^>]*>(.*?)<\/w:r>/gs)].map(m => m[1]);
  const pick = runs.find(r => HEB.test((r.match(/<w:t[^>]*>([^<]*)<\/w:t>/) || [, ""])[1])) || runs.find(r => /<w:t[ >]/.test(r)) || "";
  let rPr = (pick.match(/<w:rPr>.*?<\/w:rPr>/s) || [""])[0];
  rPr = rPr.replace(/<w:rStyle [^>]*\/>/g, "");           // drop placeholder-text style
  if (rPr === "<w:rPr></w:rPr>") { rPr = ""; }
  if (!rPr) { rPr = "<w:rPr><w:rtl/></w:rPr>"; }
  else if (!/<w:rtl\/>/.test(rPr)) { rPr = /<w:lang /.test(rPr) ? rPr.replace(/<w:lang /, "<w:rtl/><w:lang ") : rPr.replace("</w:rPr>", "<w:rtl/></w:rPr>"); }
  const run = `<w:r>${rPr}<w:t xml:space="preserve">${esc(token)}</w:t></w:r>`;
  return open[0] + pPr + run + seg.slice(endIdx);
}

async function buildLetterTemplate(srcPath) {
  const zip = await JSZip.loadAsync(fs.readFileSync(srcPath));
  const docXml = await zip.file("word/document.xml").async("string");
  const bodyAt = docXml.indexOf("<w:body>");
  const head = docXml.slice(0, bodyAt);
  const body = docXml.slice(bodyAt);
  const segs = body.split(/(?=<w:p[ >]|<w:tbl>|<w:tr[ >]|<w:sdt>)/);
  if (segs.length !== 145) { throw new Error("unexpected letter structure (" + segs.length + " segments); template map must be re-checked"); }

  // segment index -> token (indexes verified against the sample structure; see header comment)
  const MAP = {
    6: "{{date}}",
    9: null,                       // tender number content control (runs, handled below)
    16: "{{interviewee.firstName}}", 18: "{{interviewee.lastName}}", 20: "{{interviewee.idNumber}}",
    36: "{{tender.projectName}}", 39: "{{tender.scope}}", 42: "{{tender.clusterLevel}}", 44: "{{tender.roleName}}",
    50: "{{interviewMethod}}",
    58: "{{educationFit}}", 66: "{{experienceFit}}", 74: "{{examResults}}", 80: "{{teamwork}}",
    92: "{{remarks}}", 99: "{{general}}",
    108: "{{interviewer.name}}", 110: "{{interviewer.role}}", 113: "{{interviewer.dept}}", 115: "{{interviewer.phone}}",
    129: "{{approver.name}}", 131: "{{approver.role}}", 132: "{{approver.rank}}", 134: "{{approver.dept}}", 136: "{{approver.phone}}"
  };
  Object.keys(MAP).forEach(k => {
    const i = Number(k);
    if (MAP[k] === null) { return; }
    if (!/^<w:p[ >]/.test(segs[i])) { throw new Error("segment " + i + " is not a paragraph"); }
    segs[i] = setParagraphToken(segs[i], MAP[k]);
  });

  // segment 9: tender number lives in a content control, followed by an (empty) DOCVARIABLE field. Keep both.
  const s9 = segs[9];
  const sdtContentAt = s9.indexOf("<w:sdtContent>") + "<w:sdtContent>".length;
  const sdtContentEnd = s9.indexOf("</w:sdtContent>");
  const runsXml = s9.slice(sdtContentAt, sdtContentEnd);
  const rPr9 = (runsXml.match(/<w:rPr>.*?<\/w:rPr>/s) || ["<w:rPr><w:rtl/></w:rPr>"])[0];
  segs[9] = s9.slice(0, sdtContentAt) + `<w:r>${rPr9}<w:t>{{tenderId}}</w:t></w:r>` + s9.slice(sdtContentEnd);

  let out = head + segs.join("");
  out = out.replace(/<w:showingPlcHdr\/>/g, "");                                       // fields now hold real values
  // date content control: neutral machine date, replaced by the generator
  out = out.replace(/(<w:date w:fullDate=")[^"]*(")/, "$12000-01-01T00:00:00Z$2");
  zip.file("word/document.xml", out);

  // footer2: cached FILENAME field result holds the sample's file name
  const f2 = await zip.file("word/footer2.xml").async("string");
  zip.file("word/footer2.xml", f2.replace(/(<w:noProof\/>.*?<w:t[^>]*>)[^<]*(<\/w:t>)/s, "$1document$2"));

  // metadata
  let core = await zip.file("docProps/core.xml").async("string");
  core = core.replace(/(<dc:creator>)[^<]*(<\/dc:creator>)/, "$1pol-ui5$2")
    .replace(/(<cp:lastModifiedBy>)[^<]*(<\/cp:lastModifiedBy>)/, "$1pol-ui5$2");
  zip.file("docProps/core.xml", core);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

/* ------------------------------------------------------------------ XLSX */

const colNum = c => c.split("").reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
const numCol = n => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

async function buildPlacementTemplate(srcPath) {
  const zip = await JSZip.loadAsync(fs.readFileSync(srcPath));
  const sstXml = await zip.file("xl/sharedStrings.xml").async("string");
  const sst = [...sstXml.matchAll(/<si>(.*?)<\/si>/gs)].map(m => unesc([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(x => x[1]).join("")));
  let sheet = await zip.file("xl/worksheets/sheet1.xml").async("string");

  // ---- parse rows / cells
  const rows = [...sheet.match(/<sheetData>(.*)<\/sheetData>/s)[1].matchAll(/<row ([^>]*?)(?:\/>|>(.*?)<\/row>)/gs)].map(m => {
    const attrs = {};
    [...m[1].matchAll(/([\w:]+)="([^"]*)"/g)].forEach(a => { attrs[a[1]] = a[2]; });
    const cells = [...(m[2] || "").matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)].map(c => {
      const a = {};
      [...c[3].matchAll(/([\w:]+)="([^"]*)"/g)].forEach(x => { a[x[1]] = x[2]; });
      const inner = c[4] || "";
      const cell = { col: c[1], style: a.s };
      if (a.t === "s") { cell.kind = "s"; cell.text = sst[Number(inner.match(/<v>(\d+)<\/v>/)[1])]; }
      else if (/<f>/.test(inner)) { cell.kind = "f"; cell.formula = unesc(inner.match(/<f>([^<]*)<\/f>/)[1]); }
      else if (/<v>/.test(inner)) { cell.kind = "n"; cell.value = inner.match(/<v>([^<]*)<\/v>/)[1]; }
      else { cell.kind = "blank"; }
      return cell;
    });
    return { r: Number(attrs.r), attrs, cells };
  });
  const byRow = n => rows.find(r => r.r === n);
  const cellAt = (n, col) => byRow(n).cells.find(c => c.col === col);

  // ---- identify the price pieces structurally (by header text of the sample columns; texts are generic labels)
  // Candidate rows = 7..11, price rows = 12..13 (label in column A), price columns = I, J (header row 6).
  const hdr = byRow(6);
  const priceCols = hdr.cells.filter(c => /מחיר/.test(c.text || "")).map(c => c.col);
  if (priceCols.join() !== "I,J") { throw new Error("unexpected price columns: " + priceCols.join()); }
  const priceRows = rows.filter(r => r.r >= 12 && r.r <= 13).map(r => r.r);
  if (!/מחיר/.test(cellAt(12, "A").text) || !/מחיר/.test(cellAt(13, "A").text)) { throw new Error("unexpected price rows"); }

  // ---- real values -> tokens (by original coordinates)
  const setTok = (n, col, text, style) => { const c = cellAt(n, col); c.kind = "s"; c.text = text; if (style) { c.style = style; } delete c.value; delete c.formula; };
  const titleCell = cellAt(3, "E");
  titleCell.text = titleCell.text.replace(/\d+\s*$/, "").replace(/\s+$/, "") + " {{tenderId}}";
  const T = [["B", "{{row.candidateName}}"], ["C", "{{row.companyName}}"], ["D", "{{row.professional}}"], ["E", "{{row.personal}}"],
    ["F", "{{row.experience}}"], ["G", "{{row.impression}}"]];
  T.forEach(([col, t]) => setTok(7, col, t));
  const h7 = cellAt(7, "H"); h7.kind = "f"; h7.formula = "(D7+E7+F7+G7)/4"; h7.style = "12";        // plain average of the 4 scores
  setTok(7, "K", "{{row.remarks}}", "29");
  setTok(18, "B", "{{receivedCount}}");
  setTok(20, "C", "{{recommendedA}}");
  setTok(23, "C", "{{recommendedB}}");
  setTok(27, "B", "{{signer.date}}");
  setTok(27, "D", "{{signer.name}}");
  setTok(27, "F", "{{signer.role}}");

  // ---- remove price pieces and the sample's extra candidate rows; renumber; remap columns
  const DROP_ROWS = new Set([8, 9, 10, 11, 12, 13]);
  const SHIFT = DROP_ROWS.size;
  const outRows = [];
  rows.filter(r => !DROP_ROWS.has(r.r)).forEach(r => {
    const nr = r.r > 13 ? r.r - SHIFT : r.r;
    const cells = [];
    r.cells.forEach(c => {
      let col = c.col;
      if (r.r === 27 || r.r === 28) {
        if (col === "J") { return; }                       // signature (I) stays; price-style filler J dropped
      } else if (col === "I" || col === "J") { return; }   // price columns
      else if (col === "K") { if (r.r > 11 && c.kind === "blank") { return; } col = "I"; }
      else if (col === "L") { return; }
      if (c.col === "A" && c.kind === "n") { return; }      // stray number in the sample
      cells.push(Object.assign({}, c, { col }));
    });
    cells.sort((a, b) => colNum(a.col) - colNum(b.col));
    const attrs = Object.assign({}, r.attrs); delete attrs.spans; delete attrs.r;
    outRows.push({ r: nr, attrs, cells });
  });

  // ---- rebuild shared strings
  const newSst = []; const idx = new Map();
  const sIdx = t => { if (!idx.has(t)) { idx.set(t, newSst.length); newSst.push(t); } return idx.get(t); };
  const rowXml = outRows.map(r => {
    const a = Object.entries(r.attrs).map(([k, v]) => ` ${k}="${v}"`).join("");
    const cx = r.cells.map(c => {
      const ref = c.col + r.r; const s = c.style ? ` s="${c.style}"` : "";
      if (c.kind === "s") { return `<c r="${ref}"${s} t="s"><v>${sIdx(c.text)}</v></c>`; }
      if (c.kind === "f") { return `<c r="${ref}"${s}><f>${esc(c.formula)}</f></c>`; }
      if (c.kind === "n") { return `<c r="${ref}"${s}><v>${c.value}</v></c>`; }
      return `<c r="${ref}"${s}/>`;
    }).join("");
    return `<row r="${r.r}"${a}>${cx}</row>`;
  }).join("");
  const sstOut = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${newSst.length}" uniqueCount="${newSst.length}">`
    + newSst.map(t => `<si><t xml:space="preserve">${esc(t)}</t></si>`).join("") + "</sst>";
  zip.file("xl/sharedStrings.xml", sstOut);

  // ---- sheet shell
  const maxRow = outRows[outRows.length - 1].r;
  const nsDecl = sheet.match(/<worksheet [^>]*>/)[0];
  sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${nsDecl}<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:I${maxRow}"/>`
    + `<sheetViews><sheetView rightToLeft="1" tabSelected="1" workbookViewId="0"><selection activeCell="C1" sqref="C1"/></sheetView></sheetViews>`
    + `<sheetFormatPr defaultRowHeight="14.25"/><cols><col min="2" max="2" width="17.5" customWidth="1"/><col min="3" max="3" width="38" customWidth="1"/><col min="4" max="8" width="11" customWidth="1"/><col min="9" max="9" width="63.375" customWidth="1"/></cols>`
    + `<sheetData>${rowXml}</sheetData>`
    + `<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>`
    + `<pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`;
  zip.file("xl/worksheets/sheet1.xml", sheet);

  // ---- explicit dd/mm/yyyy date format for the signature date (built-in id 14 follows the machine locale -> m/d/yyyy on en-US)
  let st = await zip.file("xl/styles.xml").async("string");
  st = st.replace(/<numFmts count="1">(.*?)<\/numFmts>/s, '<numFmts count="2">$1<numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>')
    .replace(/<xf numFmtId="14" /, '<xf numFmtId="165" ');
  zip.file("xl/styles.xml", st);

  // ---- remove parts that carry sample / machine specific data
  zip.remove("xl/calcChain.xml");
  zip.remove("xl/worksheets/_rels/sheet1.xml.rels");
  Object.keys(zip.files).filter(n => n.startsWith("xl/printerSettings/")).forEach(n => zip.remove(n));
  let ct = await zip.file("[Content_Types].xml").async("string");
  ct = ct.replace(/<Default Extension="bin"[^>]*\/>/, "").replace(/<Override PartName="\/xl\/calcChain.xml"[^>]*\/>/, "");
  zip.file("[Content_Types].xml", ct);
  let rels = await zip.file("xl/_rels/workbook.xml.rels").async("string");
  zip.file("xl/_rels/workbook.xml.rels", rels.replace(/<Relationship [^>]*calcChain[^>]*\/>/, ""));
  let wb = await zip.file("xl/workbook.xml").async("string");
  wb = wb.replace(/<mc:AlternateContent.*?<\/mc:AlternateContent>/s, "").replace(/<calcPr [^>]*\/>/, "<calcPr calcId=\"191029\" fullCalcOnLoad=\"1\"/>");
  zip.file("xl/workbook.xml", wb);
  let core = await zip.file("docProps/core.xml").async("string");
  core = core.replace(/(<dc:creator>)[^<]*(<\/dc:creator>)/, "$1pol-ui5$2").replace(/(<cp:lastModifiedBy>)[^<]*(<\/cp:lastModifiedBy>)/, "$1pol-ui5$2");
  zip.file("docProps/core.xml", core);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

async function main() {
  const [letterSrc, formSrc] = process.argv.slice(2);
  if (!letterSrc || !formSrc) { console.error("usage: node build-templates.js <letter.docx> <placement-form.xlsx>"); process.exit(2); }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "recommendation-letter.template.docx"), await buildLetterTemplate(letterSrc));
  fs.writeFileSync(path.join(OUT_DIR, "placement-form.template.xlsx"), await buildPlacementTemplate(formSrc));
  console.log("templates written to " + OUT_DIR);
}
main().catch(e => { console.error(e); process.exit(1); });
