/**
 * PDF export of generated .docx / .xlsx files (development stand-in; production = server-side rendering).
 *
 * Route selection, most faithful first:
 *   1. Microsoft Word / Excel COM automation via PowerShell (ExportAsFixedFormat) - same engine the users print with.
 *   2. LibreOffice headless (soffice --convert-to pdf).
 *   3. Neither -> { available: false } and the caller reports that PDF needs Word/Excel or LibreOffice.
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync, execFileSync } = require("child_process");

const PS1 = path.join(__dirname, "office-to-pdf.ps1");

function shell() {
  for (const exe of ["pwsh", "powershell"]) {
    try { execFileSync(exe, ["-NoProfile", "-Command", "$PSVersionTable.PSVersion.Major"], { stdio: "pipe", timeout: 20000 }); return exe; } catch (e) { /* try next */ }
  }
  return null;
}

function comRegistered(progId, exe) {
  try {
    const r = spawnSync(exe, ["-NoProfile", "-Command", `if (Test-Path 'Registry::HKEY_CLASSES_ROOT\\${progId}') { 'yes' }`], { encoding: "utf8", timeout: 20000 });
    return /yes/.test(r.stdout || "");
  } catch (e) { return false; }
}

function findSoffice() {
  const cands = [process.env.SOFFICE_PATH,
    "C:\\Program Files\\LibreOffice\\program\\soffice.exe", "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe"].filter(Boolean);
  const hit = cands.find(p => fs.existsSync(p));
  if (hit) { return hit; }
  try {
    const r = spawnSync(process.platform === "win32" ? "where" : "which", ["soffice"], { encoding: "utf8" });
    const p = (r.stdout || "").split(/\r?\n/)[0].trim();
    return p && fs.existsSync(p) ? p : null;
  } catch (e) { return null; }
}

let detected = null;
/** @returns {{method:'office'|'libreoffice'|null, shell?:string, soffice?:string}} (cached per process) */
function detect() {
  if (!detected) { detected = detectUncached(); }
  return detected;
}

function detectUncached() {
  if (process.platform === "win32") {
    const exe = shell();
    if (exe && comRegistered("Word.Application", exe) && comRegistered("Excel.Application", exe)) { return { method: "office", shell: exe }; }
  }
  const so = findSoffice();
  if (so) { return { method: "libreoffice", soffice: so }; }
  return { method: null };
}

/** Runs a process without blocking the (dev server) event loop; resolves { stdout, stderr }. */
function run(cmd, args, timeoutMs) {
  return new Promise(resolve => {
    const p = spawn(cmd, args, { windowsHide: true });
    let stdout = ""; let stderr = "";
    const timer = setTimeout(() => { try { p.kill(); } catch (e) { /* ignore */ } stderr += " timeout"; }, timeoutMs);
    p.stdout.on("data", d => { stdout += d; });
    p.stderr.on("data", d => { stderr += d; });
    p.on("error", e => { clearTimeout(timer); resolve({ stdout, stderr: String(e.message) }); });
    p.on("close", () => { clearTimeout(timer); resolve({ stdout, stderr }); });
  });
}

/**
 * @param {Array<{src:string,dst:string}>} jobs absolute paths
 * @returns {Promise<{available:boolean, method:string|null, results:Array<{src,dst,ok,error}>, error?:string}>}
 */
async function convert(jobs) {
  const det = detect();
  if (!det.method) {
    return { available: false, method: null, results: [], error: "PDF export needs Microsoft Word + Excel (Windows) or LibreOffice (soffice) on this machine." };
  }
  if (!jobs.length) { return { available: true, method: det.method, results: [] }; }
  if (det.method === "office") {
    const listFile = path.join(os.tmpdir(), "pol-ui5-pdf-" + process.pid + "-" + Date.now() + ".json");
    fs.writeFileSync(listFile, JSON.stringify(jobs), "utf8");
    try {
      const r = await run(det.shell, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", PS1, "-ListFile", listFile], 240000);
      const results = (r.stdout || "").split(/\r?\n/).filter(l => l.trim().startsWith("{")).map(l => JSON.parse(l));
      const missing = jobs.filter(j => !results.some(x => x.dst === j.dst));
      missing.forEach(j => results.push({ src: j.src, dst: j.dst, ok: false, error: (r.stderr || "no output from Office automation").slice(0, 400) }));
      return { available: true, method: "office", results };
    } finally { try { fs.unlinkSync(listFile); } catch (e) { /* ignore */ } }
  }
  // LibreOffice: convert each file into its destination folder (names are kept, extension becomes .pdf)
  const results = [];
  for (const j of jobs) {
    const r = await run(det.soffice, ["--headless", "--convert-to", "pdf", "--outdir", path.dirname(j.dst), j.src], 180000);
    const produced = path.join(path.dirname(j.dst), path.basename(j.src).replace(/\.[^.]+$/, ".pdf"));
    if (produced !== j.dst && fs.existsSync(produced)) { fs.renameSync(produced, j.dst); }
    results.push({ src: j.src, dst: j.dst, ok: fs.existsSync(j.dst), error: fs.existsSync(j.dst) ? "" : (r.stderr || "conversion failed").slice(0, 400) });
  }
  return { available: true, method: "libreoffice", results };
}

module.exports = { detect, convert };
