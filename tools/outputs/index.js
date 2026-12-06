/**
 * Output generator: placement form (xlsx + pdf) and recommendation letters (docx + pdf) from the clean templates.
 *
 * DEVELOPMENT STAND-IN ONLY. In production these documents are produced server-side (ABAP / Adobe Forms or a similar
 * document service next to the logistics system), not by this Node code and not on the user's PC. The data contracts are
 * the app's own builders: FinishService.buildPlacementFormData / buildRecommendationLetterData.
 *
 * Nothing here sends e-mail or touches the network; output goes to <project>/.devcache/out/<tenderId>/.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { loadApp } = require("./load-app");
const { fillLetter } = require("./docx-fill");
const { fillPlacementForm } = require("./xlsx-fill");
const pdf = require("./pdf");

const ROOT = path.resolve(__dirname, "..", "..");
const TEMPLATES = path.join(ROOT, "templates");
const OUT_ROOT = path.join(ROOT, ".devcache", "out");
const NOT_RELEVANT = "לא רלוונטי";   // wording of the original letter for the optional "if relevant" sections
const OWN_FILE = /^(placement-form|recommendation-letter)-[\w.-]+\.(xlsx|docx|pdf)$/;

const today = () => { const d = new Date(); const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const safeId = s => String(s).replace(/[^A-Za-z0-9_-]/g, "_");

/** Validates tender id so it can be used as a folder name. */
function checkTenderId(id) {
  if (!/^[\w-]{1,40}$/.test(String(id || ""))) { throw new Error("invalid tender id"); }
  return String(id);
}

function outDirFor(tenderId) { return path.join(OUT_ROOT, checkTenderId(tenderId)); }

/**
 * @param {string} tenderId
 * @param {Object} [opts]
 * @param {Object[]} [opts.candidates] current candidates from the UI (overrides mock data); each needs companyId/companyName
 * @param {string}  [opts.date] ISO date for the letters / signature (default today)
 * @param {Object}  [opts.user] signer / interviewer details (default UserService stub)
 * @param {Object}  [opts.want] { placementXlsx, placementPdf, lettersDocx, lettersPdf } (default all true)
 * @returns {Promise<{tenderId, dir, pdf:{available,method,error}, files:Array, skipped:Array, errors:Array}>}
 */
async function generate(tenderId, opts) {
  opts = opts || {};
  const app = loadApp();
  const { InterviewLogic, FinishService, UserService, mockData, i18n } = app;
  const want = Object.assign({ placementXlsx: true, placementPdf: true, lettersDocx: true, lettersPdf: true }, opts.want || {});

  const tender = mockData.tenders.filter(t => t.tenderId === tenderId)[0];
  if (!tender) { throw new Error("tender not found: " + tenderId); }
  let cands = opts.candidates;
  if (!cands) {
    cands = [];
    tender.companies.forEach(c => c.candidates.forEach(x => cands.push(Object.assign({ companyId: c.companyId, companyName: c.name }, x))));
  }
  const user = opts.user || await UserService.getCurrentUser();
  const date = opts.date || today();

  const dir = outDirFor(tenderId);
  fs.mkdirSync(dir, { recursive: true });
  fs.readdirSync(dir).filter(f => OWN_FILE.test(f)).forEach(f => fs.unlinkSync(path.join(dir, f)));   // only our own earlier outputs

  const files = []; const errors = []; const skipped = [];
  const pdfJobs = [];
  const add = (name, kind, format, extra) => { files.push(Object.assign({ name, kind, format }, extra || {})); };

  // ---- placement form (always for all candidates; non-interviewed rows show "-")
  const formData = FinishService.buildPlacementFormData(tender, cands, { name: user.name, role: user.role, date });
  const xlsxName = `placement-form-${safeId(tenderId)}.xlsx`;
  const xlsxBuf = await fillPlacementForm(fs.readFileSync(path.join(TEMPLATES, "placement-form.template.xlsx")), formData);
  fs.writeFileSync(path.join(dir, xlsxName), xlsxBuf);
  if (want.placementXlsx) { add(xlsxName, "placementForm", "xlsx"); }
  if (want.placementPdf) { pdfJobs.push({ src: path.join(dir, xlsxName), dst: path.join(dir, xlsxName.replace(/\.xlsx$/, ".pdf")), kind: "placementForm" }); }

  // ---- recommendation letters: priority 1..HIGH_PRIORITY_MAX that pass validation
  const analysis = InterviewLogic.analyze(cands);
  const letterTpl = fs.readFileSync(path.join(TEMPLATES, "recommendation-letter.template.docx"));
  const used = new Set();
  const high = cands.filter(c => InterviewLogic.isHighPriority(c.priority))
    .sort((a, b) => Number(a.priority) - Number(b.priority));
  for (const c of high) {
    const messages = (analysis.byKey[InterviewLogic.candidateKey(c)] || { messages: [] }).messages;
    if (messages.length) {
      skipped.push({ idNumber: c.idNumber, fullName: c.fullName, companyName: c.companyName, priority: c.priority,
        reasons: messages.map(m => ({ key: m.key, args: m.args, text: i18n.get(m.key, m.args) })) });
      continue;
    }
    let base = `recommendation-letter-p${safeId(c.priority)}-${safeId(c.idNumber)}`;
    if (used.has(base)) { base += "-" + safeId(c.companyId || "x"); }
    used.add(base);
    const data = FinishService.buildRecommendationLetterData(tender, c, date, user);
    if (!String(data.examResults || "").trim()) { data.examResults = NOT_RELEVANT; }
    if (!String(data.teamwork || "").trim()) { data.teamwork = NOT_RELEVANT; }
    ["remarks", "interviewMethod", "educationFit", "experienceFit", "general"].forEach(k => { if (data[k] === undefined) { data[k] = ""; } });
    ["interviewer", "approver", "interviewee", "tender"].forEach(k => {
      data[k] = Object.assign({}, data[k]);
      Object.keys(data[k]).forEach(f => { if (data[k][f] === undefined || data[k][f] === null) { data[k][f] = ""; } });
    });
    data.approver.rank = data.approver.rank || "";
    data.interviewer.dept = data.interviewer.dept || "";
    const docxName = base + ".docx";
    const meta = { idNumber: c.idNumber, fullName: c.fullName, priority: c.priority, companyName: c.companyName };
    try {
      fs.writeFileSync(path.join(dir, docxName), await fillLetter(letterTpl, data));
      if (want.lettersDocx) { add(docxName, "recommendationLetter", "docx", meta); }
      if (want.lettersPdf) { pdfJobs.push({ src: path.join(dir, docxName), dst: path.join(dir, base + ".pdf"), kind: "recommendationLetter", meta }); }
    } catch (e) { errors.push({ file: docxName, error: e.message }); }
  }

  // ---- PDF
  let pdfInfo = { available: null, method: null };
  if (pdfJobs.length) {
    const r = await pdf.convert(pdfJobs.map(j => ({ src: j.src, dst: j.dst })));
    pdfInfo = { available: r.available, method: r.method, error: r.error };
    r.results.forEach(x => {
      const job = pdfJobs.filter(j => j.dst === x.dst)[0];
      if (x.ok) { add(path.basename(x.dst), job.kind, "pdf", job.meta); } else { errors.push({ file: path.basename(x.dst), error: x.error }); }
    });
  }
  return { tenderId, dir, pdf: pdfInfo, files, skipped, errors };
}

/** Resolves a generated file (whitelisted name pattern, no path traversal) or null. */
function resolveFile(tenderId, fileName) {
  if (!OWN_FILE.test(String(fileName || ""))) { return null; }
  const fp = path.join(outDirFor(tenderId), fileName);
  return fs.existsSync(fp) ? fp : null;
}

module.exports = { generate, resolveFile, outDirFor };
