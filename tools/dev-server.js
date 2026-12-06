/**
 * שרת פיתוח מהיר (ללא תלות חיצונית).
 *
 * רקע: `ui5 serve` טוען מאות קבצי Framework בבקשות סינכרוניות, והדפדפן נתקע (Page Unresponsive).
 * הפתרון: חבילת Framework אחת מוכנה מראש (.devcache/dist, נבנית פעם אחת: npm run build:framework),
 * וקבצי האפליקציה (webapp/) מוגשים חיים מהדיסק. שינוי בקוד = רענון דפדפן, ללא בנייה.
 *
 * שימוש: npm run dev [פורט]   (ברירת מחדל 8100)
 *
 * DEV-ONLY ENDPOINTS (פלטי מסמכים):
 *   POST /api/outputs/<tenderId>/generate        גוף JSON אופציונלי { want, candidates, date } -> רשימת הקבצים שהופקו
 *   GET  /api/outputs/<tenderId>/<fileName>      הורדת קובץ שהופק (שם קובץ מרשימה לבנה בלבד)
 * ייצור הפלטים (טופס השמה xlsx/pdf ומכתבי המלצה docx/pdf) בייצור יתבצע בצד שרת (ABAP / Adobe Forms או דומה),
 * לא כאן. המימוש שכאן (tools/outputs) הוא תחליף לפיתוח בלבד: עובד על נתוני Mock / נתוני המסך שנשלחים אליו,
 * כותב רק ל-.devcache/out, זמין רק מהמחשב המקומי (loopback), ואינו שולח דבר החוצה (לא מייל ולא רשת).
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const APP = path.join(ROOT, "webapp");
const FRAMEWORK = path.join(ROOT, ".devcache", "dist");
const PORT = Number(process.argv[2]) || 8100;
const outputs = require("./outputs");

const TYPES = {
  ".js": "text/javascript; charset=utf-8", ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".properties": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8",
  ".map": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff",
  ".ttf": "font/ttf", ".png": "image/png", ".ico": "image/x-icon"
};

if (!fs.existsSync(path.join(FRAMEWORK, "resources", "sap-ui-custom.js"))) {
  console.error("חסרה חבילת Framework. להריץ פעם אחת: npm run build:framework");
  process.exit(1);
}

/** מחזיר נתיב קובץ קיים: קודם האפליקציה (חי מהדיסק), ואחריו חבילת ה-Framework. */
function resolveFile(urlPath) {
  const rel = path.normalize(urlPath).replace(/^([/\\])+/, "");
  for (const base of [APP, FRAMEWORK]) {
    const fp = path.join(base, rel);
    if (fp.startsWith(base) && fs.existsSync(fp) && fs.statSync(fp).isFile()) { return fp; }
  }
  return null;
}

const OUTPUT_TYPES = {
  ".pdf": "application/pdf",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
};
let generating = Promise.resolve();   // Word/Excel automation must not run concurrently

function sendJson(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", c => { size += c.length; if (size > limit) { reject(new Error("body too large")); req.destroy(); } else { chunks.push(c); } });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** Dev-only outputs API. Returns true when the request was handled. */
function handleOutputsApi(req, res, urlPath) {
  const m = urlPath.match(/^\/api\/outputs\/([\w-]{1,40})\/([^/]+)$/);
  if (!m) { return false; }
  const ip = req.socket.remoteAddress || "";
  if (!/^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(ip)) { sendJson(res, 403, { error: "dev endpoint is local only" }); return true; }
  const tenderId = m[1]; const name = m[2];
  if (req.method === "POST" && name === "generate") {
    readBody(req, 5 * 1024 * 1024).then(txt => {
      const body = txt ? JSON.parse(txt) : {};
      const job = generating.then(() => outputs.generate(tenderId, { want: body.want, candidates: body.candidates, date: body.date }));
      generating = job.catch(() => {});
      return job;
    }).then(r => {
      r.files.forEach(f => { f.url = "/api/outputs/" + encodeURIComponent(tenderId) + "/" + encodeURIComponent(f.name); });
      delete r.dir;
      sendJson(res, 200, r);
    }).catch(e => sendJson(res, e.message === "tender not found: " + tenderId ? 404 : 500, { error: e.message }));
    return true;
  }
  if (req.method === "GET") {
    let fp = null;
    try { fp = outputs.resolveFile(tenderId, decodeURIComponent(name)); } catch (e) { fp = null; }
    if (!fp) { sendJson(res, 404, { error: "file not found" }); return true; }
    const ext = path.extname(fp);
    res.writeHead(200, { "Content-Type": OUTPUT_TYPES[ext] || "application/octet-stream", "Cache-Control": "no-store",
      "Content-Disposition": "attachment; filename=\"" + path.basename(fp) + "\"" });
    fs.createReadStream(fp).pipe(res);
    return true;
  }
  sendJson(res, 405, { error: "method not allowed" });
  return true;
}

http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split("?")[0]);
  if (urlPath.startsWith("/api/outputs/")) {
    if (handleOutputsApi(req, res, req.url.split("?")[0])) { return; }
    res.writeHead(404); return res.end();
  }
  if (urlPath === "/") { urlPath = "/index.html"; }
  const fp = resolveFile(urlPath);
  if (!fp && /(library|Component)-preload\.js$/.test(urlPath)) {
    // המודולים כבר בתוך החבילה המאוחדת; תשובה ריקה מונעת 404 וגיבוי איטי לטעינה בודדת.
    res.writeHead(200, { "Content-Type": "text/javascript" });
    return res.end("");
  }
  if (!fp) { res.writeHead(404); return res.end(); }

  const headers = { "Content-Type": TYPES[path.extname(fp)] || "application/octet-stream", "Cache-Control": "no-store" };
  if (urlPath === "/index.html") {
    // טוען את חבילת ה-Framework המאוחדת במקום ה-bootstrap הלא-מאוחד.
    const html = fs.readFileSync(fp, "utf8").replace("resources/sap-ui-core.js", "resources/sap-ui-custom.js");
    res.writeHead(200, headers);
    return res.end(html);
  }
  res.writeHead(200, headers);
  fs.createReadStream(fp).pipe(res);
}).listen(PORT, () => console.log("http://localhost:" + PORT + "/index.html#/tender/2025-0142"));
