const D = require("docx");
const fs = require("fs");
const path = require("path");
const JSZip = require("jszip");

const SHOTS = path.join(__dirname, "shots");
const OUT = path.join(__dirname, "..", "..", "docs", "tables-spec-for-developer-v2.docx");
const F = "Arial";

/* ---------- helpers (RTL) ---------- */
function rtl(text, o = {}) {
  const size = o.size || 22;
  return new D.TextRun({
    text, bold: o.bold, italics: o.italics, color: o.color, size, sizeComplexScript: size,
    rightToLeft: true, language: { value: "he-IL", bidirectional: "he-IL" },
    font: { ascii: F, hAnsi: F, cs: F }
  });
}
function para(text, o = {}) {
  return new D.Paragraph({
    bidirectional: true,
    spacing: { before: o.before || 0, after: o.after === undefined ? 100 : o.after, line: 300 },
    keepNext: o.keepNext,
    children: Array.isArray(text) ? text : [rtl(text, o)]
  });
}
function h1(t) {
  return new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, bidirectional: true, keepNext: true, pageBreakBefore: false, children: [rtl(t, { bold: true, size: 32 })] });
}
function h2(t) {
  return new D.Paragraph({ heading: D.HeadingLevel.HEADING_2, bidirectional: true, keepNext: true, children: [rtl(t, { bold: true, size: 26 })] });
}
function bullet(t) {
  return new D.Paragraph({ bidirectional: true, numbering: { reference: "bul", level: 0 }, spacing: { after: 60, line: 300 }, children: [rtl(t)] });
}
const BORDER = { style: D.BorderStyle.SINGLE, size: 4, color: "9AA5B1" };
const BORDERS = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
function cell(content, width, o = {}) {
  const lines = Array.isArray(content) ? content : [content];
  return new D.TableCell({
    width: { size: width, type: D.WidthType.DXA },
    borders: BORDERS,
    shading: o.fill ? { type: D.ShadingType.CLEAR, fill: o.fill, color: "auto" } : undefined,
    margins: { top: 50, bottom: 50, left: 80, right: 80 },
    verticalAlign: D.VerticalAlign.TOP,
    children: lines.map(l => new D.Paragraph({ bidirectional: true, spacing: { after: 20, line: 260 }, children: [rtl(String(l), { size: 18, bold: o.bold })] }))
  });
}
function table(headers, rows, widths, opts = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  const head = new D.TableRow({ tableHeader: true, cantSplit: true, children: headers.map((h, i) => cell(h, widths[i], { fill: "DCE6F2", bold: true })) });
  const body = rows.map(r => new D.TableRow({
    cantSplit: true,
    children: r.map((c, i) => cell(c, widths[i], { fill: opts.newCol !== undefined && r[opts.newCol] === "חדש" ? "FFF8E1" : undefined }))
  }));
  return new D.Table({ width: { size: total, type: D.WidthType.DXA }, columnWidths: widths, visuallyRightToLeft: true, rows: [head, ...body] });
}
function gap() { return new D.Paragraph({ spacing: { after: 120 }, children: [] }); }
function img(file, caption, bullets) {
  const data = fs.readFileSync(path.join(SHOTS, file));
  return [
    new D.Paragraph({ bidirectional: true, keepNext: true, spacing: { before: 200, after: 80 }, children: [rtl(caption, { bold: true, size: 22 })] }),
    new D.Paragraph({ keepNext: true, spacing: { after: 100 }, children: [new D.ImageRun({ type: "png", data, transformation: { width: 700, height: 443 }, altText: { title: caption, description: caption, name: file } })] }),
    ...bullets.map(b => bullet(b)),
    gap()
  ];
}

/* ---------- field tables ---------- */
const FW = [1900, 1400, 600, 800, 1300, 5038, 2200, 1600];
const FH = ["שדה", "סוג ואורך", "מפתח", "קיים / חדש", "מי מזין", "תיאור ומשמעות בתהליך", "ערכים וקודים", "איפה במסך"];
const SYS = "מערכת";

const T_HDR = [
  ["MANDT", "CLNT 3", "כן", "קיים", SYS, "סביבה (client).", "", ""],
  ["TENDER_NUMBER", "CHAR 20", "כן", "קיים", "ממשק", "מספר המכרז. מזהה ייחודי. כל מסך עובד על מכרז אחד לפי המספר הזה.", "למשל 2025-0142", "תמונה 1: כותרת המסך"],
  ["NAME", "CHAR 50", "", "קיים", "ממשק", "שם המכרז. מוצג ככותרת המסך.", "", "תמונה 1"],
  ["CREATE_TIME", "DEC 15 (TIMESTAMP)", "", "קיים", SYS, "מועד יצירת רשומת המכרז.", "", ""],
  ["STATUS", "CHAR 1", "", "חדש", "שרת", [
    "סטטוס המכרז. קובע אם המסך נפתח לעריכה או לתצוגה בלבד.",
    "ריק = לא הושלם: המכרז בעבודה. D = הושלם: הרמ\"ד לחץ \"סיים\" והנתונים נשלחו הלאה. C = בוטל: הרמ\"ד לחץ \"בטל מכרז\".",
    "ב-D וב-C המסך מוצג לתצוגה בלבד. זה גם מחליף את הטיוטה: אין טבלת טיוטה, והשמירה נעשית ישירות בטבלאות."
  ], "ריק = לא הושלם\nD = הושלם\nC = בוטל".split("\n"), "תמונה 1: תג \"בעבודה\", כפתורי \"סיים\" ו\"בטל מכרז\""],
  ["LAST_ACTION", "CHAR 10", "", "חדש", "שרת (אוטומטי)", "הפעולה האחרונה שבוצעה במכרז. נשמרת הפעולה האחרונה בלבד, ללא היסטוריה. השרת קובע אותה בכל קריאת שמירה, סיום או ביטול.", ["SAVE = שמירה", "FINISH = סיום", "CANCEL = ביטול"], ""],
  ["LAST_ACTION_BY", "CHAR 12", "", "חדש", "שרת (אוטומטי)", "המשתמש שביצע את הפעולה האחרונה.", "", ""],
  ["LAST_ACTION_TIME", "DEC 15 (TIMESTAMP)", "", "חדש", "שרת (אוטומטי)", "מועד הפעולה האחרונה.", "", ""]
];
const T_HDR2 = [
  ["RECEIVED_DATE", "DATS", "", "לבירור", "ממשק", "תאריך קבלת חבילת המכרז. המסך מציג אותו עם סימון וי.", "", "תמונה 1: \"התקבלה חבילה\""],
  ["LAST_CHANGE_DATE", "DATS", "", "לבירור", "ממשק", "תאריך השינוי האחרון בנתוני המכרז במערכת הקיימת.", "", "תמונה 1: \"שינוי אחרון\""],
  ["PROJECT_NAME, CLUSTER, LEVEL, ROLE_NAME, SCOPE_PCT, LOCATION", "טקסט / מספר", "", "לבירור", "ממשק", "פרטי המשרה של המכרז (פרויקט, אשכול, רמה, שם תפקיד, היקף משרה באחוזים, מיקום). המכרז הוא למשרה אחת. הפרטים מודפסים במכתב ההמלצה ובטופס ההשמה. לא מוצגים בטבלה הראשית.", "", "מסמכי הפלט"]
];
const T_COMP = [
  ["MANDT", "CLNT 3", "כן", "קיים", SYS, "סביבה (client).", "", ""],
  ["TENDER_NUMBER", "CHAR 20", "כן", "קיים", "ממשק", "המכרז שהחברה הגישה אליו הצעה.", "", ""],
  ["BID_NUMBER", "CHAR 10", "כן", "קיים", "ממשק", "מספר הצעת המחיר. כל הצעה שייכת לחברה אחת, ולכן ההצעה מייצגת את \"החברה במכרז\". מועמד מוגש תמיד במסגרת הצעה. אותה ת\"ז יכולה להופיע בשתי הצעות באותו מכרז.", "", "תמונה 1: סיכום חברות, מסנן חברה"],
  ["COMPANY_NAME", "CHAR 50", "", "קיים", "ממשק", "שם החברה. מוצג בסיכום החברות, במסנן החברה ובשורת כל מועמד. לא נשמרים נתוני מחיר: ההצעה מופיעה רק כקובץ מצורף.", "", "תמונה 1"]
];
const T_CAND = [
  ["MANDT", "CLNT 3", "כן", "קיים", SYS, "סביבה (client).", "", ""],
  ["TENDER_NUMBER", "CHAR 20", "כן", "קיים", "ממשק", "המכרז.", "", ""],
  ["BID_NUMBER", "CHAR 10", "כן", "קיים", "ממשק", "ההצעה (החברה) שהגישה את המועמד.", "", ""],
  ["CAND_ID", "CHAR 20 (PRDNI)", "כן", "קיים", "ממשק", "מספר זהות (ת\"ז) של המועמד. יחד עם מספר המכרז ומספר ההצעה הוא מזהה את שורת המועמד. אותה ת\"ז בשתי הצעות = שתי שורות.", "", "תמונה 1: מתחת לשם"],
  ["CAND_NAME", "CHAR 80 (PAD_CNAME)", "", "קיים", "ממשק", "שם מלא של המועמד.", "", "תמונה 1: עמודת שם מלא"],
  ["PRIORITY", "NUMC 1", "", "חדש", "משתמש", [
    "העדיפות שהרמ\"ד נותן למועמד שהוא ממליץ עליו. 1 = הראשון בהמלצה. 0 = ללא תעדוף (אין חובה לתעדף).",
    "כל עדיפות 1-3 היא \"עדיפות גבוהה\": היא מחייבת למלא את פרטי המכתב (טבלת REC) ומפיקה מכתב המלצה.",
    "כללים: אין שני מועמדים באותה עדיפות באותו מכרז. אותה ת\"ז בכמה הצעות (תרחיש חריג): ראיון מוזן תחת הצעה אחת בלבד, ובשורה האחרת ההזנה נחסמת והיא פטורה מוולידציה."
  ], ["0 = ללא תעדוף", "1, 2, 3"], "תמונה 1: עמודת \"תעדוף\"; תמונה 2"],
  ["SCORE_PROF", "INT 1", "", "חדש", "משתמש", "ציון \"התאמה מקצועית\", אחד מארבעת הפרמטרים של הראיון.", ["0 = לא הוזן", "1-10 = ציון"], "תמונה 1: עמודת \"התאמה מקצועית\""],
  ["SCORE_PERS", "INT 1", "", "חדש", "משתמש", "ציון \"התאמה אישית\".", ["0 = לא הוזן", "1-10 = ציון"], "תמונה 1: עמודת \"התאמה אישית\""],
  ["SCORE_EXP", "INT 1", "", "חדש", "משתמש", "ציון \"ניסיון רלוונטי\".", ["0 = לא הוזן", "1-10 = ציון"], "תמונה 1: עמודת \"ניסיון רלוונטי\""],
  ["SCORE_IMPR", "INT 1", "", "חדש", "משתמש", "ציון \"התרשמות כללית\".", ["0 = לא הוזן", "1-10 = ציון"], "תמונה 1: עמודת \"התרשמות כללית\""],
  ["FINAL_SCORE", "DEC 4,2", "", "חדש", "נגזר (שרת)", "הציון הסופי של המועמד: ממוצע פשוט של ארבעת הציונים, מעוגל לשתי ספרות. אם אחד הציונים לא הוזן (0), הציון הסופי הוא 0 ומוצג \"-\". אין משקלים ואין מחיר. השרת מחשב ושומר, וה-UI מחשב להצגה מיידית.", "0 = לא חושב", "תמונה 1: עמודת \"ציון סופי\"; תמונה 2: בכותרת החלון"],
  ["INT_SUMMARY", "STRING", "", "חדש", "משתמש", "סיכום חופשי של הראיון. חובה לכל מועמד לפני \"סיים\". מידע רגיש, ללא הגבלת אורך קבועה.", "", "תמונה 2: שדה \"סיכום ראיון\""],
  ["INT_DATE", "DATS", "", "חדש", "שרת (אוטומטי)", "תאריך השמירה האחרונה של נתוני הראיון (ציונים, סיכום, עדיפות). השרת קובע אותו. המסך לא מזין ולא שולח.", "", "לא מוצג כרגע"],
  ["INTERVIEWER", "CHAR 12", "", "חדש", "שרת (אוטומטי)", "המשתמש המחובר (הרמ\"ד) בשמירה האחרונה של נתוני הראיון. מראיין וקצין מאשר הם הרמ\"ד המחובר, ואינם מוזנים.", "", "לא מוצג כרגע"],
  ["NOINT_REASON", "CHAR 12", "", "חדש", "משתמש", [
    "סיבה לכך שמועמד לא רואיין (בטופס ההשמה הוא מסומן \"-\" עם ההערה). ריק = המועמד רואיין.",
    "כשנבחרה סיבה, שדות הראיון מקופלים: התעדוף והסיכום מוסתרים והציונים בטבלה נעולים. השרת מנקה אותם בשמירה (ציונים 0, סיכום ריק, עדיפות 0). הסיבה מודפסת בטופס ההשמה כהערה."
  ], ["ריק = רואיין", "WITHDREW = הסיר מועמדות", "NO_SHOW = לא הופיע", "CV_REJECTED = לא מתאים לפי קו\"ח", "PRIOR_FAILED = נכשל בהליך קודם", "OTHER = אחר"], "תמונה 2, תמונה 9: \"סיבת אי-ראיון\""],
  ["CONFLICT_ACK", "CHAR 1", "", "חדש", "משתמש", "אישור הרמ\"ד שנבדק ניגוד עניינים. נדרש רק למועמד שעבר במשטרה ומתועדף 1-3. בלי האישור אי אפשר ללחוץ \"סיים\".", "X = אושר", "תמונה 8: \"ניגוד עניינים\""],
  ["CONFLICT_ACK_BY", "CHAR 12", "", "חדש", "שרת (אוטומטי)", "המשתמש שאישר.", "", ""],
  ["CONFLICT_ACK_TIME", "DEC 15 (TIMESTAMP)", "", "חדש", "שרת (אוטומטי)", "מועד האישור.", "", ""],
  ["CHANGED_BY", "CHAR 12", "", "חדש", "שרת (אוטומטי)", "המשתמש שעדכן את השורה לאחרונה.", "", ""],
  ["CHANGE_TIME", "DEC 15 (TIMESTAMP)", "", "חדש", "שרת (אוטומטי)", "מועד העדכון האחרון. תואם ל-CREATE_TIME הקיים.", "", ""]
];
const T_REC = [
  ["MANDT, TENDER_NUMBER, BID_NUMBER, CAND_ID", "כמו ב-CAND", "כן", "חדש", SYS, "מפתח זהה לשורת המועמד. קשר 1:1. שורה נוצרת רק כשהמועמד בעדיפות 1-3.", "", ""],
  ["INT_METHOD", "CHAR 1", "", "חדש", "משתמש", "אופן ביצוע הראיון. נשמר הקוד, והמסך מציג את התיאור. חובה בעדיפות 1-3.", ["1 = אישי", "2 = טלפוני", "3 = וידאו"], "תמונה 3: \"אופן ביצוע הראיון\""],
  ["EDU_FIT", "STRING", "", "חדש", "משתמש", "התרשמות מהתאמת ההשכלה לדרישת המכרז. נכנס למכתב ההמלצה. חובה בעדיפות 1-3.", "", "תמונה 3"],
  ["EXP_FIT", "STRING", "", "חדש", "משתמש", "התרשמות מהתאמת הניסיון לדרישות המכרז. נכנס למכתב ההמלצה. חובה בעדיפות 1-3.", "", "תמונה 3"],
  ["EXAM_RES", "STRING", "", "חדש", "משתמש", "תוצאות בחינה, אם רלוונטי. רשות.", "", "תמונה 3"],
  ["TEAMWORK", "STRING", "", "חדש", "משתמש", "התרשמות מעבודת צוות, אם רלוונטי. רשות.", "", "תמונה 3"],
  ["REMARKS", "STRING", "", "חדש", "משתמש", "הערות. רשות.", "", "תמונה 3"],
  ["GENERAL", "STRING", "", "חדש", "משתמש", "סיכום כללי במכתב ההמלצה. חובה בעדיפות 1-3.", "", "תמונה 3"],
  ["CHANGED_BY, CHANGE_TIME", "CHAR 12, DEC 15", "", "חדש", "שרת (אוטומטי)", "משתמש ומועד העדכון האחרון.", "", ""]
];
const T_FILE = [
  ["DocumentName", "CHAR 80", "כן", "קיים (OData)", "ממשק", "שם הקובץ כפי שמוצג למשתמש.", "", "תמונה 4"],
  ["DocumentType", "CHAR 4", "כן", "קיים (OData)", "ממשק", "קוד של 4 תווים (נראה כפורמט הקובץ). חלק מהמפתח.", "", ""],
  ["Dokar, Doknr, Dokvr, Doktl", "CHAR 3, 25, 2, 3", "", "קיים (OData)", "ממשק", "מזהי המסמך ב-DMS. כפתור \"פתח קובץ\" פותח את זרם המדיה (CandidateFileStreamData).", "", "תמונה 4: כפתור \"פתח קובץ\""],
  ["ContentBase64", "STRING", "", "קיים (OData)", "ממשק", "תוכן הקובץ בתוך הישות. המסך לא קורא אותו (כבד).", "", ""],
  ["FileCategory", "CHAR 12", "", "חדש", "שרת", "קטגוריית הקובץ לפי Dokar: קובעת אייקון ותווית במסך.", ["CV = קורות חיים", "EDUCATION = השכלה", "SUPPORTING = מסמך נלווה", "BID = הצעת מחיר", "SUMMARY = קובץ סיכום מכרז"], "תמונה 4; תמונה 1"],
  ["TenderFile (ישות חדשה)", "-", "", "חדש", "שרת", "קבצים ברמת מכרז (סיכום) והצעה (הצעת מחיר), עם אותם שדות.", "", "תמונה 1"]
];

const T_BG = [
  ["FORMER_POLICE", "חיווי (כן / לא)", "נגזר", "חיווי \"עבד במשטרה\": האם ל-CAND_ID יש תיעוד של שירות במשטרה. הבדיקה מתבצעת בצד שרת בעת הכניסה לאפליקציה (פתיחת המכרז), לפי ת\"ז כל מועמד, מול טבלאות ה-PA ב-HR. התוצאה מוצגת לקריאה בלבד ואינה נשמרת בטבלאות המכרז.", "תמונה 1: תג \"עבד במשטרה\"; תמונה 8"],
  ["FORMER_POLICE_DETAILS", "טקסט", "נגזר", "פרטי השירות (יחידה ושנים). מוצגים בלשונית הרקע.", "תמונה 8"],
  ["OTHER_COMPANIES", "טקסט", "נגזר מ-CAND", "אותו CAND_ID הוגש גם בהצעה אחרת (BID_NUMBER אחר) באותו מכרז. מוצג כחיווי \"הוגש גם ע\"י: ...\" בשורת המועמד.", "תמונה 1"],
  ["PREVIOUS_TENDERS_COUNT", "מספר", "נגזר מ-CAND", "מספר המכרזים האחרים שבהם הופיע אותו CAND_ID. מוצג כתג \"מכרזים קודמים (n)\".", "תמונה 1: תג כחול; תמונה 8"],
  ["PREVIOUS_INTERVIEWS", "רשימה", "נגזר מ-CAND", "ראיונות קודמים של אותו CAND_ID במכרזים אחרים: מכרז, תאריך (INT_DATE), מראיין (INTERVIEWER), ציונים וסיכום. מוצגים בחלון \"ראיונות קודמים\".", "תמונה 8: כפתור \"ראיונות קודמים\""]
];
const CODES = [
  ["PRIORITY", "0", "ללא תעדוף"], ["PRIORITY", "1 / 2 / 3", "עדיפות 1 / 2 / 3"],
  ["INT_METHOD", "1", "אישי"], ["INT_METHOD", "2", "טלפוני"], ["INT_METHOD", "3", "וידאו"],
  ["STATUS (מכרז)", "ריק", "לא הושלם (מוצג \"בעבודה\")"], ["STATUS (מכרז)", "D", "הושלם"], ["STATUS (מכרז)", "C", "בוטל"],
  ["NOINT_REASON", "ריק", "רואיין"], ["NOINT_REASON", "WITHDREW", "הסיר מועמדות"], ["NOINT_REASON", "NO_SHOW", "לא הופיע לראיון"], ["NOINT_REASON", "CV_REJECTED", "לא מתאים לפי קורות החיים"], ["NOINT_REASON", "PRIOR_FAILED", "נכשל בהליך קודם"], ["NOINT_REASON", "OTHER", "אחר"],
  ["LAST_ACTION", "SAVE / FINISH / CANCEL", "שמירה / סיום / ביטול"], ["CONFLICT_ACK", "X", "אושר ניגוד עניינים"],
  ["FILE_CATEGORY", "CV / EDUCATION / SUPPORTING / BID / SUMMARY", "קורות חיים / השכלה / מסמך נלווה / הצעת מחיר / קובץ סיכום מכרז"]
];
const ODATA = [
  ["GetOpenMode", "TenderNumber", "Mode (EDIT / DISPLAY), Message", "נקרא בפתיחת מכרז. SAP מנהל את הנעילה. ב-DISPLAY המסך נפתח לקריאה בלבד וההודעה מוצגת למשתמש כפי שהתקבלה. גם Status = D או C מחייב תצוגה בלבד"],
  ["ReleaseLock", "TenderNumber", "-", "נקרא ביציאה מהמסך ובסגירת הלשונית. אין חידוש או תפוגה בצד הלקוח"],
  ["FinishTender", "TenderNumber", "Success, רשימת הודעות", "כפתור \"סיים\". הלקוח שומר (changeset) ואז קורא ל-FinishTender, והשרת בודק את הנתונים השמורים בלבד ולא את מה שבמסך. השרת חוזר על כל הוולידציות (פרק 10). בהצלחה: Status = D, LastAction = FINISH, שליחה לממשקים (חלק מהסיום), שחרור נעילה. אין פעולת פתיחה מחדש"],
  ["CancelTender", "TenderNumber", "Success", "כפתור \"בטל מכרז\". Status = C, LastAction = CANCEL"],
  ["שמירה (ללא פעולה נפרדת)", "שורות TenderCandidate ו-TenderCandRec שהשתנו", "תוצאה והודעות שגיאה", "כפתור \"שמירה\". $batch עם changeset של עדכונים (MERGE) על שתי הישויות. השרת בודק שהמשתמש מחזיק בנעילה, מחשב FinalScore, קובע שדות ביקורת ו-LastAction = SAVE. שמירה אינה מחייבת שלמות הנתונים"],
  ["CodeValueSet (ישות)", "ListName", "Code, Text", "מחזיר קודים ותיאורים לרשימות הבחירה. ListName: PRIORITY, INT_METHOD, NOINT_REASON, FILE_CATEGORY, TENDER_STATUS. התיאורים אינם מוגדרים בקוד המסך"],
  ["CurrentUser (ישות)", "-", "UserName, FullName, RoleName, DeptName, Rank, Phone", "המשתמש המחובר. במכתב ההמלצה ובטופס ההשמה הוא המראיין והקצין המאשר"],
  ["GenerateOutputs (אופציונלי)", "TenderNumber, Want", "קובץ (זרם)", "כפתור \"הפק מסמכים\": טופס השמה ומכתבי המלצה, מנתונים שמורים בלבד (הלקוח שומר לפני הקריאה). בייצור בצד שרת"]
];

/* ---------- document ---------- */
const kids = [];
kids.push(new D.Paragraph({ heading: D.HeadingLevel.TITLE, bidirectional: true, spacing: { after: 120 }, children: [rtl("מסמך תכן: טבלאות ושדות מסך ניהול מועמדים במכרזים", { bold: true, size: 40 })] }));
kids.push(para("מסך UI5 לרמ\"ד: ראיון, ציונים, תעדוף והמלצה למועמדי הצעות מחיר בכל מכרז. המסמך מפרט כל טבלה וכל שדה, ומה המשמעות שלו בתהליך. הוא כולל צילומי מסך של האפליקציה (נתוני דמו בלבד, כל השמות והת\"ז בדויים).", { after: 60 }));
kids.push(para("שדות מסומנים \"קיים\" הוקמו כבר. שדות מסומנים \"חדש\" מוצעים להוספה (שורות מסומנות בצהוב). \"לבירור\" = המסך משתמש בנתון אך מקורו טרם נקבע.", { after: 200 }));

kids.push(h1("1. מבנה הנתונים בקצרה"));
kids.push(para("שלוש טבלאות הבסיס הקיימות וטבלה חדשה אחת מוצעת (REC). הקבצים נקראים מ-DMS. לכל מכרז יש כמה הצעות (חברות), ולכל הצעה כמה מועמדים. למועמד בעדיפות 1-3 יש שורת המלצה אחת."));
kids.push(table(["טבלה", "תפקיד", "מפתח", "קשר"], [
  ["/MBT/HR_TENDER/", "כותרת המכרז: מספר, שם, סטטוס.", "MANDT, TENDER_NUMBER", "אב"],
  ["/MBT/HR_TND_COMP/", "החברות (ההצעות) שהגישו למכרז.", "MANDT, TENDER_NUMBER, BID_NUMBER", "הצעות של מכרז"],
  ["/MBT/HR_TND_CAND/", "המועמדים שהוגשו בכל הצעה. כאן נשמרים הציונים, הסיכום והעדיפות.", "MANDT, TENDER_NUMBER, BID_NUMBER, CAND_ID", "מועמדים של הצעה"],
  ["/MBT/HR_TND_REC/ (חדשה)", "פרטי מכתב ההמלצה למועמד בעדיפות 1-3.", "כמו CAND", "1:1 למועמד"],
], [3300, 6000, 3800, 1738]));
kids.push(gap());
kids.push(para("עקרונות שהוחלט עליהם:"));
[
  "כל הנתונים נשמרים בטבלאות (אין שמירה בדפדפן ואין טבלת טיוטה). \"טיוטה\" היא סטטוס המכרז: לא הושלם / הושלם / בוטל.",
  "\"לא הוזן\" נשמר כ-0.",
  "עמודות קבועות בכל הטבלאות.",
  "ערכי רשימה נשמרים כקוד. התיאור מוצג במסך ואינו נשמר בשורה.",
  "הנעילה מנוהלת ב-SAP. שירות OData מודיע לאפליקציה אם להיפתח בעריכה או בתצוגה, ומחזיר הודעה להצגה.",
  "נתוני רקע (עבר במשטרה, מכרזים קודמים, חברות אחרות) מוצגים כחיווי לקריאה בלבד. הם אינם נשמרים בטבלאות אלו (פרק 8).",
  "יומן: נשמרת הפעולה האחרונה בלבד (מי ומתי), ללא היסטוריית שינויים.",
  "אין הרשאות נפרדות: משתמש שנכנס לאפליקציה רשאי לגשת לכולה.",
  "המועמד, ההצעה והמכרז הם המפתח. המראיין והקצין המאשר הם הרמ\"ד המחובר ואינם מוזנים."
].forEach(t => kids.push(bullet(t)));

kids.push(h1("2. מסכי האפליקציה ומשמעות השדות"));
kids.push(para("הצילומים הבאים מראים את המסך ואת השדות שנשמרים. מספר התמונה מופיע בעמודת \"איפה במסך\" בטבלאות."));
kids.push(...img("01-main.png", "תמונה 1: מסך המכרז", [
  "כותרת: מספר המכרז (TENDER_NUMBER), שם המכרז (NAME) ותג הסטטוס (STATUS). \"בעבודה\" = לא הושלם.",
  "סיכום חברות: שורה לכל הצעה (BID_NUMBER, COMPANY_NAME) עם מספר המועמדים, כמה הושלמו, כמה בעדיפות 1-3, ממוצע הציון הסופי וקובץ הצעת המחיר.",
  "טבלת מועמדים: שם (CAND_NAME), ת\"ז (CAND_ID), חברה, ארבעת הציונים (SCORE_*), ציון סופי (FINAL_SCORE) ותעדוף (PRIORITY). הציונים והתעדוף מוזנים ישירות בטבלה.",
  "תגים מתחת לשם (לקריאה בלבד): \"עבד במשטרה\" (כתום) ו\"מכרזים קודמים (n)\" (כחול). שורה אדומה \"הוגש גם ע\"י: ...\" = אותו מועמד הוגש גם בהצעה אחרת באותו מכרז.",
  "עמודת \"סיכום\": וי ירוק = המועמד הושלם (ציונים וסיכום, ובעדיפות 1-3 גם פרטי ההמלצה). משולש כתום = חסרים נתונים.",
  "כפתורי התחתית: \"שמירה\", \"הפק מסמכים\", \"סיים\", \"בטל מכרז\". הכפתור \"פרטים\" (עיפרון) בכל שורה פותח את חלון המועמד."
]));
kids.push(...img("02-dialog-interview.png", "תמונה 2: חלון מועמד, לשונית \"ראיון\"", [
  "סיבת אי-ראיון (NOINT_REASON): רשימת בחירה. \"רואיין\" = ריק. כשנבחרה סיבה, המועמד פטור מציונים וסיכום.",
  "תעדוף (PRIORITY): ניתן גם כאן. כשנבחרת עדיפות 1-3 מופיעה הלשונית \"המלצה\".",
  "סיכום ראיון (INT_SUMMARY): שדה חובה (כוכבית).",
  "בכותרת החלון: שם המועמד, ת\"ז, החברה והציון הסופי (FINAL_SCORE). הכפתורים \"הבא\" ו\"הקודם\" עוברים בין המועמדים לפי סדר הטבלה."
]));
kids.push(...img("03-dialog-recommendation.png", "תמונה 3: חלון מועמד, לשונית \"המלצה\" (עדיפות 1-3)", [
  "השדות מזינים את מכתב ההמלצה (טבלת REC): אופן ביצוע הראיון (INT_METHOD, רשימת בחירה לפי קוד), התאמת השכלה (EDU_FIT), התאמת ניסיון (EXP_FIT), תוצאות בחינה (EXAM_RES), עבודת צוות (TEAMWORK), הערות (REMARKS), כללי (GENERAL).",
  "כוכבית = שדה חובה בעדיפות 1-3. תוצאות בחינה, עבודת צוות והערות הם רשות."
]));
kids.push(...img("04-dialog-files.png", "תמונה 4: חלון מועמד, לשונית \"קבצים\"", [
  "קרוסלה של הקבצים של המועמד (קורות חיים, השכלה, נלווים) וגם הצעת המחיר של החברה (טבלת FILE).",
  "\"פתח קובץ\" פותח את המסמך מ-DMS לפי DMS_DOC_ID. אין הזנה בלשונית הזו."
]));
kids.push(...img("05-main-unsaved.png", "תמונה 5: שינויים שלא נשמרו", [
  "אחרי הזנה מופיע \"יש שינויים שלא נשמרו\" וכפתור \"שמירה\" נהיה פעיל. השמירה נעשית רק בלחיצה על הכפתור (SaveTender). יציאה מהמסך עם שינויים שלא נשמרו מציגה אזהרה.",
  "בדוגמה הוזנו ארבעה ציונים למועמד, והציון הסופי חושב מיד (FINAL_SCORE)."
]));
kids.push(...img("07-finish-errors.png", "תמונה 6: לחיצה על \"סיים\" כשחסרים נתונים", [
  "\"סיים\" בודק את כל המועמדים. אם חסרים נתונים, ההודעה מציינת כמה מועמדים חסרים, והשורות מסומנות באדום עם פירוט מה חסר (למשל שדה המלצה חובה).",
  "רק כשהכול מלא: STATUS = D והנתונים נשלחים הלאה."
]));
kids.push(...img("06-display-mode.png", "תמונה 7: מכרז במצב תצוגה בלבד", [
  "כשהמכרז נעול על ידי רמ\"ד אחר (או STATUS = D / C), המסך נפתח לקריאה בלבד: אין כפתורי שמירה וסיום, וכל שדות הקלט חסומים.",
  "ההודעה בראש המסך מגיעה משירות ה-OData (MESSAGE) ומוצגת כפי שהיא."
]));

kids.push(...img("08-dialog-background.png", "תמונה 8: חלון מועמד, לשונית \"רקע וקבצים\" (מועמד שעבר במשטרה)", [
  "פרטי רקע (לקריאה בלבד): עבר במשטרה, פרטי שירות, חברות אחרות שהגישו את המועמד, מספר מכרזים קודמים וכפתור \"ראיונות קודמים\".",
  "ניגוד עניינים (CONFLICT_ACK): תיבת אישור שמוצגת רק למועמד שעבר במשטרה ומתועדף 1-3. נדרשת לפני \"סיים\".",
  "בכותרת החלון מופיע גם התג \"עבד במשטרה בעבר\"."
]));
kids.push(...img("09-dialog-not-interviewed.png", "תמונה 9: מועמד שלא רואיין", [
  "אחרי בחירת סיבת אי-ראיון (כאן \"לא הופיע לראיון\") התעדוף והסיכום מקופלים, והציון הסופי מוצג \"-\". בטבלה הראשית הציונים והתעדוף של המועמד נעולים, והמועמד נחשב \"הושלם\".",
  "ביטול הסיבה (בחירת \"רואיין\") מחזיר את שדות הראיון לעריכה, ריקים."
]));
kids.push(h1("3. טבלת /MBT/HR_TENDER/ (כותרת מכרז)"));
kids.push(table(FH, T_HDR, FW, { newCol: 3 }));
kids.push(gap());
kids.push(h2("שדות תצוגה והדפסה שהמסך צריך (מקור לבירור)"));
kids.push(para("המסך והמסמכים מציגים נתונים נוספים של המכרז. כרגע הם אינם בטבלה. צריך להחליט אם יתווספו אליה או שיגיעו מממשק."));
kids.push(table(FH, T_HDR2, FW));

kids.push(h1("4. טבלת /MBT/HR_TND_COMP/ (חברות במכרז)"));
kids.push(table(FH, T_COMP, FW, { newCol: 3 }));

kids.push(h1("5. טבלת /MBT/HR_TND_CAND/ (מועמדים במכרז)"));
kids.push(para("זו הטבלה המרכזית. כל שורה היא מועמד אחד בהצעה אחת של מכרז אחד."));
kids.push(table(FH, T_CAND, FW, { newCol: 3 }));
kids.push(gap());
kids.push(para("הערה לגבי ציונים: 0 פירושו \"לא הוזן\", ולכן הציון התקף הוא 1-10. רשימת הבחירה במסך מציגה \"-\" במקום 0."));

kids.push(h1("6. טבלת /MBT/HR_TND_REC/ (פרטי מכתב המלצה, חדשה)"));
kids.push(table(FH, T_REC, FW, { newCol: 3 }));

kids.push(h1("7. קבצים (DMS)"));
kids.push(para("אין טבלת Z נוספת: הקבצים נקראים מ-DMS דרך הישות TenderCandFile שכבר קיימת בשירות. נדרשת קטגוריית קובץ, וקבצים ברמת מכרז והצעה."));
kids.push(table(FH, T_FILE, FW, { newCol: 3 }));

kids.push(h1("8. נתוני רקע לתצוגה (לא נשמרים)"));
kids.push(para("המסך מציג חיוויים על המועמד מתוך מקורות אחרים. הם לקריאה בלבד ואינם שדות בטבלאות הנשמרות. בעת הכניסה לאפליקציה השרת בודק כל מועמד לפי הת\"ז מול טבלאות ה-PA (HR) ומחזיר את החיווי \"עבד במשטרה\" ופרטי השירות. שלושת הנתונים האחרונים נגזרים מטבלת CAND עצמה לפי CAND_ID."));
kids.push(table(["נתון", "סוג", "מקור", "תיאור ומשמעות בתהליך", "איפה במסך"], T_BG, [2600, 1700, 1700, 6238, 2600]));
kids.push(h1("9. רשימות קודים"));
kids.push(para("בשורה נשמר הקוד. התיאור מגיע משירות ValueHelp (או מדומיין עם Fixed Values) ומוצג במסך."));
kids.push(table(["שדה", "קוד", "תיאור במסך"], CODES, [3000, 4500, 7338]));

kids.push(h1("10. כללים ולוגיקה"));
kids.push(h2("חישוב"));
kids.push(bullet("FINAL_SCORE = ממוצע פשוט של SCORE_PROF, SCORE_PERS, SCORE_EXP ו-SCORE_IMPR, מעוגל לשתי ספרות. אם אחד מהם 0, הציון הסופי 0."));
kids.push(h2("מתי מועמד נחשב \"הושלם\""));
kids.push(bullet("מועמד עם סיבת אי-ראיון (NOINT_REASON) נחשב הושלם בלי ציונים וסיכום, ואינו יכול לקבל עדיפות."));
kids.push(bullet("אחרת: כל ארבעת הציונים 1-10 וסיכום ראיון לא ריק."));
kids.push(bullet("אם העדיפות 1-3: גם INT_METHOD, EDU_FIT, EXP_FIT ו-GENERAL מלאים."));
kids.push(h2("כללים בין מועמדים (נבדקים ב\"סיים\")"));
kids.push(bullet("אין שני מועמדים באותה עדיפות (1, 2 או 3) באותו מכרז."));
kids.push(bullet("אותה ת\"ז בכמה הצעות (תרחיש חריג): ראיון מוזן תחת הצעה אחת בלבד, ובשורה האחרת ההזנה נחסמת והיא פטורה מוולידציה. אם הוזן ראיון ביותר מהצעה אחת, \"סיים\" נחסם עד שיישאר ראיון אחד."));
kids.push(bullet("מועמד שעבר במשטרה ומתועדף 1-3 מחייב אישור ניגוד עניינים (CONFLICT_ACK) לפני \"סיים\"."));
kids.push(h2("סיום וביטול"));
kids.push(bullet("\"סיים\" כולל שמירה: ההזנות נשמרות ואז נבדקות. מותר רק כשכל המועמדים הושלמו וכללי הביניים עומדים. אז STATUS = D והנתונים נשלחים לממשקים כחלק מהסיום."));
kids.push(bullet("אין חזרה מהושלם (D) או בוטל (C) בממשק. במקרה הצורך המיישם משנה את הסטטוס ידנית בטבלת המכרז."));
kids.push(bullet("\"בטל מכרז\": STATUS = C."));
kids.push(bullet("ב-D וב-C המסך תצוגה בלבד."));
kids.push(h2("מסמכי פלט"));
kids.push(bullet("טופס השמה (Excel/PDF): שורה לכל מועמד עם החברה, ארבעת הציונים, הציון הסופי וההערה (עדיפות או סיבת אי-ראיון). ציון 0 מופיע ריק."));
kids.push(bullet("מכתב המלצה (Word/PDF) לכל מועמד בעדיפות 1-3: שדות REC (אופן הראיון מופיע כתיאור), פרטי המשרה מכותרת המכרז, ופרטי הרמ\"ד המחובר כמראיין וכקצין מאשר."));
kids.push(bullet("ההפקה בייצור מתבצעת בצד שרת. המנגנון שבאפליקציה הוא תחליף פיתוח בלבד."));
kids.push(bullet("הפקה מנתונים שמורים בלבד: לחיצה על הפקת מסמכים שומרת קודם את ההזנות שטרם נשמרו."));
kids.push(h2("הנעילה"));
kids.push(bullet("הנעילה מנוהלת ב-SAP. ה-UI אינו מנהל תפוגה או חידוש, ורק קורא ל-GetOpenMode בפתיחה ול-ReleaseLock ביציאה."));
kids.push(bullet("כתיבה ל-CAND ול-REC צריכה להיבדק בשרת: רק משתמש שמחזיק בנעילה רשאי לכתוב."));

kids.push(h1("11. שירות OData (תקציר החוזה)"));
kids.push(table(["פעולה", "קלט", "פלט", "הערות"], ODATA, [2400, 2600, 2800, 5038]));

kids.push(h1("12. החלטות שהתקבלו ושאלות פתוחות"));
kids.push(h2("הוחלט"));
kids.push(bullet("\"סיים\" כולל שמירה, ושליחה לממשקים היא חלק מהסיום. הדפסה והפקת מסמכים בכפתורים נפרדים."));
kids.push(bullet("אין חזרה מהושלם (D) או בוטל (C) בממשק. במקרה הצורך המיישם משנה את הסטטוס ידנית בטבלת המכרז."));
kids.push(bullet("חבילת המכרז אינה משתנה אחרי שהמכרז נפתח לרמ\"ד."));
kids.push(bullet("הפקת מסמכים ומסמכי הדפסה רק ממידע שנשמר: לחיצה על הפקה שומרת קודם."));
kids.push(bullet("שלוש עדיפויות (1-3). אין אזהרה כשלא הוגדר תעדוף."));
kids.push(bullet("אותה ת\"ז בכמה הצעות (תרחיש חריג): ראיון מוזן תחת הצעה אחת בלבד."));
kids.push(bullet("מסך 1 (כניסה עם ת\"ז או שם) נשאר בגרסה. ההחלטה על חשיפתו תתקבל בהמשך."));
kids.push(bullet("סיבת אי-ראיון: שדה בחירה בחלון המועמד עם ערכים כלליים (כולל \"אחר\")."));
kids.push(bullet("יומן ביקורת: רק הפעולה האחרונה (LAST_ACTION, LAST_ACTION_BY, LAST_ACTION_TIME) וכן CHANGED_BY ו-CHANGE_TIME בשורות. אין היסטוריה."));
kids.push(bullet("הרשאות: אין אובייקט הרשאה נפרד. משתמש שנכנס לאפליקציה רשאי לגשת לכולה."));
kids.push(bullet("קודי אופן הראיון (1 אישי, 2 טלפוני, 3 וידאו) אושרו."));
kids.push(bullet("שמירה בכפתור יזום בלבד."));
kids.push(bullet("חיווי \"עבד במשטרה\": בדיקה בצד שרת בעת הכניסה לאפליקציה, לפי ת\"ז, מול טבלאות ה-PA. לא נשמר בטבלאות המכרז."));
kids.push(bullet("מועמד שלא רואיין: שדות הראיון מקופלים, והשרת מנקה אותם."));
kids.push(h2("פתוח"));
kids.push(bullet("בדיקת HR: איזו טבלה ואיזה שדה ב-PA קובעים \"עבד במשטרה\", ומאיפה נלקחים פרטי השירות (יחידה ושנים). ההנחה הראשונית: איתור לפי PA0770 ואז קריאה מ-PA0000, PA0001 ו-PA0002. צריך לאמת בלנדסקייפ. כרגע המסך משתמש בנתוני דמו. ההרשאות לקריאת נתוני HR והאישור לגישה אליהם עדיין לא התקבלו."));
kids.push(bullet("מקור פרטי המשרה ותאריכי החבילה והשינוי של המכרז (פרק 3)."));
kids.push(bullet("ערכי Dokar לכל קטגוריית קובץ (פרק 7), או חישוב FileCategory בשרת."));
kids.push(bullet("הממשקים שאליהם נשלחים הנתונים ב\"סיים\" (אליצור / TIPCO, הלוגיסטיקה) ותרחיש כישלון באמצע הרצף."));

const doc = new D.Document({
  creator: "מסמך תכן", title: "מסמך תכן: טבלאות ושדות מסך ניהול מועמדים",
  styles: {
    default: { document: { run: { font: { ascii: F, hAnsi: F, cs: F }, size: 22, sizeComplexScript: 22 } } },
    paragraphStyles: [
      { id: "Title", name: "Title", basedOn: "Normal", next: "Normal", run: { font: F, size: 40, bold: true }, paragraph: { spacing: { before: 0, after: 120 } } },
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: F, size: 32, bold: true, color: "1F3864" }, paragraph: { spacing: { before: 360, after: 140 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: F, size: 26, bold: true, color: "2F5496" }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 1 } }
    ]
  },
  numbering: { config: [{ reference: "bul", levels: [{ level: 0, format: D.LevelFormat.BULLET, text: "•", alignment: D.AlignmentType.RIGHT, style: { paragraph: { bidirectional: true, indent: { right: 540, hanging: 270 } } } }] }] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838, orientation: D.PageOrientation.LANDSCAPE }, margin: { top: 900, bottom: 900, left: 1000, right: 1000 } } },
    footers: { default: new D.Footer({ children: [new D.Paragraph({ bidirectional: true, children: [rtl("עמוד ", { size: 16 }), new D.TextRun({ children: [D.PageNumber.CURRENT], size: 16 })] })] }) },
    children: kids
  }]
});

(async () => {
  let buf = await D.Packer.toBuffer(doc);
  const zip = await JSZip.loadAsync(buf, { createFolders: false });
  // document-level RTL settings (see hebrew-rtl-documents skill)
  let x = await zip.file("word/document.xml").async("string");
  if (x.includes("<w:docGrid")) { x = x.replace(/<w:docGrid/g, "<w:bidi/><w:docGrid"); }
  else { x = x.replace(/<\/w:sectPr>/g, "<w:bidi/></w:sectPr>"); }
  zip.file("word/document.xml", x);
  let st = await zip.file("word/styles.xml").async("string");
  if (st.includes("<w:rPrDefault>")) st = st.replace(/<w:rPrDefault>\s*<w:rPr>/, "<w:rPrDefault><w:rPr><w:lang w:val=\"he-IL\" w:bidi=\"he-IL\"/>");
  zip.file("word/styles.xml", st);
  let se = await zip.file("word/settings.xml").async("string");
  if (!se.includes("themeFontLang")) se = se.replace("</w:compat>", "</w:compat><w:themeFontLang w:val=\"he-IL\" w:bidi=\"he-IL\"/>");
  zip.file("word/settings.xml", se);
  // drop folder entries

  const clean = new JSZip();
  for (const n of Object.keys(zip.files)) { if (!zip.files[n].dir) clean.file(n, await zip.files[n].async("nodebuffer"), { createFolders: false }); }
  buf = await clean.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  fs.writeFileSync(OUT, buf);
  console.log("written", OUT, buf.length);
  const chk = (await JSZip.loadAsync(buf)).file("word/document.xml").async("string");
  const xml = await chk;
  console.log("bidiVisual tables:", (xml.match(/<w:bidiVisual/g) || []).length, "tables:", (xml.match(/<w:tbl>/g) || []).length);
  console.log("sectPr bidi:", (xml.match(/<w:bidi\/><w:docGrid|<w:bidi\/><\/w:sectPr>/g) || []).length);
  const bad = (xml.match(/<w:pPr>(?:(?!<\/w:pPr>).)*<w:bidi\/>(?:(?!<\/w:pPr>).)*<w:jc [^>]*>/g) || []).length + (xml.match(/<w:pPr>(?:(?!<\/w:pPr>).)*<w:jc [^>]*>(?:(?!<\/w:pPr>).)*<w:bidi\/>/g) || []).length;
  console.log("bidi paragraphs with jc:", bad);
})();
