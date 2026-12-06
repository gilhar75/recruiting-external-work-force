/**
 * Fills templates/recommendation-letter.template.docx by editing the OOXML: every {{token}} sits alone in one
 * <w:t> of a run inside the original paragraphs / content controls, so formatting, RTL run settings and the
 * content controls (date, drop-down, text) of the original template are untouched.
 *
 * RTL notes (real Word, not only LibreOffice): paragraphs keep the template's own alignment (no w:jc="right" is ever
 * added - on an RTL paragraph it would render LEFT in Word); tables keep the template's w:bidiVisual; runs are w:rtl.
 */
"use strict";
const JSZip = require("jszip");

const BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
const esc = s => String(s).replace(BAD_XML, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function get(obj, dotted) {
  return dotted.split(".").reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), obj);
}

/** Text -> sequence of <w:t> separated by <w:br/> (line breaks of the user's multi-line input). */
function textToRunContent(text) {
  const lines = String(text === undefined || text === null ? "" : text).replace(BAD_XML, "").split(/\r\n|\r|\n/);
  return lines.map(l => `<w:t xml:space="preserve">${esc(l === "" ? " " : l)}</w:t>`).join("<w:br/>");
}

/** "2026-02-05" -> { display: "05/02/2026", iso: "2026-02-05T00:00:00Z" } */
function parseDate(sIso) {
  const m = String(sIso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) { return { display: String(sIso || ""), iso: "" }; }
  return { display: `${m[3]}/${m[2]}/${m[1]}`, iso: `${m[1]}-${m[2]}-${m[3]}T00:00:00Z` };
}

/**
 * @param {Buffer} templateBuf
 * @param {Object} data  buildRecommendationLetterData() result (+ presentation defaults applied by the caller)
 * @returns {Promise<Buffer>}
 */
async function fillLetter(templateBuf, data) {
  const zip = await JSZip.loadAsync(templateBuf);
  let xml = await zip.file("word/document.xml").async("string");
  const d = parseDate(data.date);
  const flat = Object.assign({}, data, { date: d.display });
  xml = xml.replace(/<w:t(?: [^>]*)?>\{\{([\w.]+)\}\}<\/w:t>/g, (all, key) => {
    const v = get(flat, key);
    if (v === undefined) { throw new Error("template token without data: {{" + key + "}}"); }
    return textToRunContent(v);
  });
  if (d.iso) { xml = xml.replace(/(<w:date w:fullDate=")[^"]*(")/, `$1${d.iso}$2`); }
  const left = xml.match(/\{\{[\w.]+\}\}/);
  if (left) { throw new Error("unreplaced token " + left[0]); }
  zip.file("word/document.xml", xml);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

module.exports = { fillLetter, parseDate };
