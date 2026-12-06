#!/usr/bin/env node
/**
 * CLI: node tools/generate-outputs.js <tenderId> [--no-pdf] [--date yyyy-mm-dd]
 *
 * Writes into .devcache/out/<tenderId>/ : placement form (.xlsx, .pdf) and one recommendation letter (.docx, .pdf) per
 * priority 1-3 candidate that passes the "finish" validation. Uses fake mock data (webapp/model/mockData.json).
 * Development stand-in: production generation is server-side (ABAP / Adobe Forms or similar). Sends nothing anywhere.
 */
"use strict";
const { generate } = require("./outputs");
const { loadApp } = require("./outputs/load-app");

(async () => {
  const args = process.argv.slice(2);
  const tenderId = args.find(a => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--date");
  if (!tenderId) { console.error("usage: node tools/generate-outputs.js <tenderId> [--no-pdf] [--date yyyy-mm-dd]"); process.exit(2); }
  const di = args.indexOf("--date");
  const noPdf = args.includes("--no-pdf");
  const r = await generate(tenderId, {
    date: di >= 0 ? args[di + 1] : undefined,
    want: noPdf ? { placementPdf: false, lettersPdf: false } : undefined
  });
  const i18n = loadApp().i18n;
  console.log("output folder: " + r.dir);
  r.files.forEach(f => console.log("  " + f.name));
  if (r.pdf.method) { console.log("PDF via: " + r.pdf.method); }
  if (r.pdf.available === false) { console.warn("PDF not produced: " + r.pdf.error); }
  r.skipped.forEach(s => console.warn(`skipped letter (priority ${s.priority}) ${s.fullName}: ` + s.reasons.map(x => i18n.get(x.key, x.args)).join("; ")));
  r.errors.forEach(e => console.error("error " + e.file + ": " + e.error));
  process.exit(r.errors.length ? 1 : 0);
})().catch(e => { console.error(e.message); process.exit(1); });
