/**
 * Fills templates/placement-form.template.xlsx by editing the OOXML.
 * Row 7 of the template is the repeating candidate row: it is cloned once per candidate (same cell styles, formula
 * for the plain average of the 4 scores) and all rows below are shifted down. Summary rows / signature block follow.
 * Text is written as inline strings (escaped); the sheet keeps rightToLeft="1" from the template.
 */
"use strict";
const JSZip = require("jszip");

const BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
const esc = s => String(s).replace(BAD_XML, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unesc = s => String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const TEMPLATE_ROW = 7;
const SCORE_KEYS = ["professional", "personal", "experience", "impression"];

function get(obj, dotted) { return dotted.split(".").reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), obj); }

function excelSerial(sIso) {
  const m = String(sIso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) { return null; }
  return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000);
}

const isNum = v => v !== undefined && v !== null && v !== "" && isFinite(Number(v));

/** Cell XML for a resolved value (number, text, or empty). */
function cellXml(ref, style, value) {
  const s = style ? ` s="${style}"` : "";
  if (typeof value === "number") { return `<c r="${ref}"${s}><v>${value}</v></c>`; }
  if (value === "" || value === undefined || value === null) { return `<c r="${ref}"${s}/>`; }
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
}

/**
 * @param {Buffer} templateBuf
 * @param {Object} data buildPlacementFormData() result; signer.date is ISO (yyyy-mm-dd)
 */
async function fillPlacementForm(templateBuf, data) {
  const zip = await JSZip.loadAsync(templateBuf);
  const sst = [...(await zip.file("xl/sharedStrings.xml").async("string")).matchAll(/<si>(.*?)<\/si>/gs)]
    .map(m => unesc([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(x => x[1]).join("")));
  let sheet = await zip.file("xl/worksheets/sheet1.xml").async("string");
  const rowsXml = sheet.match(/<sheetData>(.*)<\/sheetData>/s)[1];
  const rows = [...rowsXml.matchAll(/<row r="(\d+)"([^>]*?)>(.*?)<\/row>/gs)].map(m => ({ r: Number(m[1]), attrs: m[2], inner: m[3] }));

  const cands = data.rows || [];
  const shift = Math.max(cands.length, 1) - 1;

  const flat = {
    tenderId: data.tenderId,
    receivedCount: data.receivedCount,
    recommendedA: (data.recommendedA || []).join(", "),
    recommendedB: (data.recommendedB || []).join(", "),
    recommendedC: (data.recommendedC || []).join(", "),
    signer: { name: (data.signer || {}).name || "", role: (data.signer || {}).role || "" }
  };
  const signerSerial = excelSerial((data.signer || {}).date);

  /** Re-emits the cells of a template row with a new row number, resolving tokens. */
  function emitRow(row, newR, rowCtx) {
    const cells = [...row.inner.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)].map(c => {
      const col = c[1]; const attrs = c[2]; const inner = c[3] || "";
      const style = (attrs.match(/\bs="(\d+)"/) || [])[1];
      const ref = col + newR;
      if (/t="s"/.test(attrs)) {
        const text = sst[Number(inner.match(/<v>(\d+)<\/v>/)[1])];
        const whole = text.match(/^\{\{([\w.]+)\}\}$/);
        if (whole) {
          const key = whole[1];
          if (key === "signer.date") { return cellXml(ref, style, signerSerial === null ? "" : signerSerial); }
          if (key === "receivedCount") { return cellXml(ref, style, Number(flat.receivedCount)); }
          const v = key.startsWith("row.") ? (rowCtx || {})[key.slice(4)] : get(flat, key);
          if (v === undefined) { throw new Error("template token without data: {{" + key + "}}"); }
          return cellXml(ref, style, typeof v === "number" ? v : String(v));
        }
        return cellXml(ref, style, text.replace(/\{\{([\w.]+)\}\}/g, (_, k) => {
          const v = get(flat, k);
          if (v === undefined) { throw new Error("template token without data: {{" + k + "}}"); }
          return v;
        }));
      }
      if (/<f>/.test(inner)) {
        const f = unesc(inner.match(/<f>([^<]*)<\/f>/)[1]).replace(/([A-Z]+)7\b/g, "$1" + newR);
        if (rowCtx && rowCtx.average === null) { return cellXml(ref, style, ""); }   // no average without all 4 scores
        return `<c r="${ref}"${style ? ` s="${style}"` : ""}><f>${esc(f)}</f><v>${rowCtx ? rowCtx.average : 0}</v></c>`;
      }
      return inner ? `<c r="${ref}"${style ? ` s="${style}"` : ""}>${inner}</c>` : cellXml(ref, style, "");
    });
    return `<row r="${newR}"${row.attrs}>${cells.join("")}</row>`;
  }

  const out = [];
  rows.forEach(row => {
    if (row.r < TEMPLATE_ROW) { out.push(emitRow(row, row.r, null)); return; }
    if (row.r > TEMPLATE_ROW) { out.push(emitRow(row, row.r + shift, null)); return; }
    const list = cands.length ? cands : [{}];
    list.forEach((c, i) => {
      const sc = k => (isNum(c[k]) ? Number(c[k]) : "-");
      const all4 = SCORE_KEYS.every(k => isNum(c[k]));
      out.push(emitRow(row, TEMPLATE_ROW + i, {
        candidateName: c.candidateName || "", companyName: c.companyName || "",
        professional: cands.length ? sc("professional") : "", personal: cands.length ? sc("personal") : "",
        experience: cands.length ? sc("experience") : "", impression: cands.length ? sc("impression") : "",
        remarks: c.remarks || "",
        average: all4 ? SCORE_KEYS.reduce((a, k) => a + Number(c[k]), 0) / 4 : null
      }));
    });
  });

  const maxRow = rows[rows.length - 1].r + shift;
  sheet = sheet.replace(/<sheetData>.*<\/sheetData>/s, () => `<sheetData>${out.join("")}</sheetData>`)
    .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:I${maxRow}"/>`);
  zip.file("xl/worksheets/sheet1.xml", sheet);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

module.exports = { fillPlacementForm };
