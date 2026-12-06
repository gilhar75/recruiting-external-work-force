const D = require("docx");
const fs = require("fs");
const path = require("path");
const JSZip = require("jszip");
const OUT = path.join(__dirname, "..", "..", "docs", "odata-additions-request.docx");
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
  return new D.Paragraph({ bidirectional: true, spacing: { before: o.before || 0, after: o.after === undefined ? 100 : o.after, line: 300 }, keepNext: o.keepNext, children: [rtl(text, o)] });
}
function h1(t) { return new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, bidirectional: true, keepNext: true, children: [rtl(t, { bold: true, size: 32 })] }); }
function h2(t) { return new D.Paragraph({ heading: D.HeadingLevel.HEADING_2, bidirectional: true, keepNext: true, children: [rtl(t, { bold: true, size: 26 })] }); }
function bullet(t) { return new D.Paragraph({ bidirectional: true, numbering: { reference: "bul", level: 0 }, spacing: { after: 60, line: 300 }, children: [rtl(t)] }); }
const BORDER = { style: D.BorderStyle.SINGLE, size: 4, color: "9AA5B1" };
const BORDERS = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
function cell(content, width, o = {}) {
  const lines = Array.isArray(content) ? content : [content];
  return new D.TableCell({
    width: { size: width, type: D.WidthType.DXA }, borders: BORDERS,
    shading: o.fill ? { type: D.ShadingType.CLEAR, fill: o.fill, color: "auto" } : undefined,
    margins: { top: 50, bottom: 50, left: 80, right: 80 }, verticalAlign: D.VerticalAlign.TOP,
    children: lines.map(l => new D.Paragraph({ bidirectional: true, spacing: { after: 20, line: 260 }, children: [rtl(String(l), { size: 18, bold: o.bold })] }))
  });
}
function table(headers, rows, widths) {
  const total = widths.reduce((a, b) => a + b, 0);
  const head = new D.TableRow({ tableHeader: true, cantSplit: true, children: headers.map((h, i) => cell(h, widths[i], { fill: "DCE6F2", bold: true })) });
  const body = rows.map(r => new D.TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, widths[i])) }));
  return new D.Table({ width: { size: total, type: D.WidthType.DXA }, columnWidths: widths, visuallyRightToLeft: true, rows: [head, ...body] });
}
function gap() { return new D.Paragraph({ spacing: { after: 120 }, children: [] }); }

/* ---------- content ---------- */
const FW = [2000, 1800, 1500, 1200, 3100, 3238]; // 12838
const FH = ["Property מוצע", "שדה ABAP", "סוג", "עדכון / מקור", "מקור במסך", "הערה"];
const SRV = "שרת", USR = "משתמש (עדכון)", CALC = "מחושב (קריאה בלבד)", RO = "קריאה בלבד";

const T_HEADER = [
  ["Status", "STATUS", "CHAR 1", SRV, "תג הסטטוס בכותרת. קובע מצב עריכה או תצוגה בלבד", "ריק = לא הושלם, D = הושלם, C = בוטל. בהושלם ובבוטל המסך לתצוגה בלבד"],
  ["LastAction", "LAST_ACTION", "CHAR 10", SRV, "לא מוצג", "SAVE / FINISH / CANCEL. הפעולה האחרונה בלבד, ללא היסטוריה"],
  ["LastActionBy", "LAST_ACTION_BY", "CHAR 12", SRV, "לא מוצג", "המשתמש שביצע את הפעולה האחרונה"],
  ["LastActionTime", "LAST_ACTION_TIME", "Timestamp", SRV, "לא מוצג", "מועד הפעולה האחרונה"],
  ["PackageReceivedDate", "RECEIVED_DATE", "DATS", RO, "\"התקבלה חבילה ממרום\" בכותרת", "ריק = מוצג סימון X אדום"],
  ["LastChangeDate", "LAST_CHANGE_DATE", "DATS", RO, "\"שינוי אחרון\" בכותרת", "תאריך השינוי האחרון בנתוני המכרז במערכת הקיימת"],
  ["ProjectName", "PROJECT_NAME", "CHAR", RO, "מכתב המלצה, טופס השמה", "פרטי המשרה. מכרז = משרה אחת"],
  ["ClusterName", "CLUSTER", "CHAR", RO, "מכתב המלצה", "אשכול"],
  ["LevelName", "LEVEL", "CHAR", RO, "מכתב המלצה", "רמה"],
  ["RoleName", "ROLE_NAME", "CHAR", RO, "מכתב המלצה, טופס השמה", "שם תפקיד"],
  ["ScopePercent", "SCOPE_PCT", "DEC 5,2", RO, "מכתב המלצה", "היקף משרה. 100 מוצג \"מלאה\""],
  ["Location", "LOCATION", "CHAR", RO, "טופס השמה", "מיקום"]
];
const T_CAND_IN = [
  ["Priority", "PRIORITY", "NUMC 1", USR, "עמודת \"תעדוף\", חלון מועמד", "0 = ללא תעדוף, 1-3. כל עדיפות 1-3 מחייבת פרטי המלצה. אין שני מועמדים באותה עדיפות באותו מכרז. אותה ת\"ז בכמה הצעות (תרחיש חריג): ראיון מוזן תחת הצעה אחת בלבד, ובשורה האחרת ההזנה נחסמת והיא פטורה מוולידציה"],
  ["ScoreProf", "SCORE_PROF", "INT 1", USR, "עמודה \"התאמה מקצועית\"", "0 = לא הוזן, 1-10"],
  ["ScorePers", "SCORE_PERS", "INT 1", USR, "עמודה \"התאמה אישית\"", "0 = לא הוזן, 1-10"],
  ["ScoreExp", "SCORE_EXP", "INT 1", USR, "עמודה \"ניסיון רלוונטי\"", "0 = לא הוזן, 1-10"],
  ["ScoreImpr", "SCORE_IMPR", "INT 1", USR, "עמודה \"התרשמות כללית\"", "0 = לא הוזן, 1-10"],
  ["IntSummary", "INT_SUMMARY", "STRING", USR, "\"סיכום ראיון\" בחלון המועמד", "חובה לפני \"סיים\" (למעט מועמד שלא רואיין). ללא הגבלת אורך קבועה"],
  ["NoIntReason", "NOINT_REASON", "CHAR 12", USR, "\"סיבת אי-ראיון\" בחלון המועמד", "ריק = רואיין. קודים: WITHDREW, NO_SHOW, CV_REJECTED, PRIOR_FAILED, OTHER. כשנבחרה סיבה השרת מנקה ציונים, סיכום ועדיפות"],
  ["ConflictAck", "CONFLICT_ACK", "CHAR 1", USR, "תיבת \"ניגוד עניינים\" בלשונית הרקע", "X = אושר. נדרש לפני \"סיים\" לעובד משטרה בעבר שמתועדף 1-3"]
];
const T_CAND_SRV = [
  ["FinalScore", "FINAL_SCORE", "DEC 4,2", SRV, "עמודת \"ציון סופי\", בכותרת חלון המועמד", "ממוצע פשוט של ארבעת הציונים, מעוגל לשתי ספרות. 0 אם אחד הציונים לא הוזן. השרת מחשב מחדש בכל שמירה"],
  ["IntDate", "INT_DATE", "DATS", SRV, "\"ראיונות קודמים\"", "תאריך השמירה האחרונה של נתוני הראיון (ציונים, סיכום, עדיפות). המסך לא שולח"],
  ["Interviewer", "INTERVIEWER", "CHAR 12", SRV, "\"ראיונות קודמים\"", "המשתמש המחובר בשמירה האחרונה של נתוני הראיון"],
  ["ConflictAckBy", "CONFLICT_ACK_BY", "CHAR 12", SRV, "לא מוצג", "המשתמש שאישר"],
  ["ConflictAckTime", "CONFLICT_ACK_TIME", "Timestamp", SRV, "לא מוצג", "מועד האישור"],
  ["ChangedBy", "CHANGED_BY", "CHAR 12", SRV, "לא מוצג", "המשתמש שעדכן את השורה לאחרונה"],
  ["ChangeTime", "CHANGE_TIME", "Timestamp", SRV, "לא מוצג", "מועד העדכון האחרון"]
];
const T_CAND_CALC = [
  ["FormerPolice", "(נגזר מ-PA)", "CHAR 1 (X)", CALC, "תג \"עבד במשטרה\"; לשונית \"רקע וקבצים\"; סינון", "בדיקה לפי CandId מול טבלאות ה-PA, בעת פתיחת המכרז. לא נשמר בטבלאות המכרז"],
  ["FormerPoliceUnit", "(נגזר מ-PA)", "CHAR", CALC, "\"פרטי שירות\"", "יחידה"],
  ["FormerPoliceFromYear", "(נגזר מ-PA)", "NUMC 4", CALC, "\"פרטי שירות\"", "שנת תחילה"],
  ["FormerPoliceToYear", "(נגזר מ-PA)", "NUMC 4", CALC, "\"פרטי שירות\"", "שנת סיום"],
  ["PrevTenderCount", "(נגזר מ-CAND)", "INT", CALC, "תג \"מכרזים קודמים (n)\"; לשונית הרקע", "מספר המכרזים האחרים שבהם הופיע אותו CandId"],
  ["PrevInterviewCount", "(נגזר מ-CAND)", "INT", CALC, "כפתור \"ראיונות קודמים\"", "מספר ראיונות עם תוכן במכרזים אחרים"]
];
const T_REC = [
  ["IntMethod", "INT_METHOD", "CHAR 1", USR, "\"אופן ביצוע הראיון\" (לשונית \"המלצה\")", "1 = אישי, 2 = טלפוני, 3 = וידאו. חובה בעדיפות 1-3"],
  ["EduFit", "EDU_FIT", "STRING", USR, "התרשמות - התאמת השכלה לדרישת המכרז", "חובה בעדיפות 1-3. נכנס למכתב ההמלצה"],
  ["ExpFit", "EXP_FIT", "STRING", USR, "התרשמות - התאמת ניסיון לדרישות המכרז", "חובה בעדיפות 1-3. נכנס למכתב ההמלצה"],
  ["ExamRes", "EXAM_RES", "STRING", USR, "התרשמות - תוצאות בחינה (אם רלוונטי)", "רשות"],
  ["Teamwork", "TEAMWORK", "STRING", USR, "התרשמות - עבודת צוות (אם רלוונטי)", "רשות"],
  ["Remarks", "REMARKS", "STRING", USR, "הערות", "רשות"],
  ["General", "GENERAL", "STRING", USR, "כללי", "חובה בעדיפות 1-3"],
  ["ChangedBy, ChangeTime", "CHANGED_BY, CHANGE_TIME", "CHAR 12, Timestamp", SRV, "לא מוצג", "משתמש ומועד העדכון האחרון"]
];
const T_FILES = [
  ["TenderFile (ישות חדשה)", "-", "ישות", "-", "קובץ סיכום מכרז (כותרת), קובץ הצעת מחיר (טבלת החברות)", "קבצים ברמת מכרז והצעה. מפתח: TenderNumber, BidNumber (ריק לקובץ ברמת מכרז), DocumentName, DocumentType. אותם שדות כמו TenderCandFile (DocumentName, DocumentType, Dokar, Doknr, Dokvr, Doktl), וזרם מדיה כמו CandidateFileStreamData. ניווטים: HeaderToFilesNav, CompanyToFilesNav"],
  ["FileCategory (ב-TenderCandFile וב-TenderFile)", "(נגזר מ-Dokar)", "CHAR 12", RO, "אייקון ותווית קובץ בקרוסלה", "CV / EDUCATION / SUPPORTING / BID / SUMMARY. אפשרות חלופית: למסור את ערכי Dokar המתאימים לכל קטגוריה, והמיפוי יוגדר בלקוח"]
];
const T_ACT = [
  ["GetOpenMode", "TenderNumber", "Mode (EDIT / DISPLAY), Message", "נקרא בפתיחת מכרז. SAP מנהל את הנעילה. ב-DISPLAY המסך נפתח לקריאה בלבד וההודעה מוצגת למשתמש כפי שהתקבלה. גם Status = D או C מחייב תצוגה בלבד"],
  ["ReleaseLock", "TenderNumber", "-", "נקרא ביציאה מהמסך ובסגירת הלשונית. אין חידוש או תפוגה בצד הלקוח"],
  ["FinishTender", "TenderNumber", "Success, רשימת הודעות", "כפתור \"סיים\". הלקוח שומר (changeset) ואז קורא ל-FinishTender, והשרת בודק את הנתונים השמורים בלבד ולא את מה שבמסך. השרת חוזר על כל הוולידציות (פרק 9). בהצלחה: Status = D, LastAction = FINISH, שליחה לממשקים (חלק מהסיום), שחרור נעילה. אין פעולת פתיחה מחדש"],
  ["CancelTender", "TenderNumber", "Success", "כפתור \"בטל מכרז\". Status = C, LastAction = CANCEL"],
  ["שמירה (ללא פעולה נפרדת)", "שורות TenderCandidate ו-TenderCandRec שהשתנו", "תוצאה והודעות שגיאה", "כפתור \"שמירה\". $batch עם changeset של עדכונים (MERGE) על שתי הישויות. השרת בודק שהמשתמש מחזיק בנעילה, מחשב FinalScore, קובע שדות ביקורת ו-LastAction = SAVE. שמירה אינה מחייבת שלמות הנתונים"],
  ["CodeValueSet (ישות)", "ListName", "Code, Text", "מחזיר קודים ותיאורים לרשימות הבחירה. ListName: PRIORITY, INT_METHOD, NOINT_REASON, FILE_CATEGORY, TENDER_STATUS. התיאורים אינם מוגדרים בקוד המסך"],
  ["CurrentUser (ישות)", "-", "UserName, FullName, RoleName, DeptName, Rank, Phone", "המשתמש המחובר. במכתב ההמלצה ובטופס ההשמה הוא המראיין והקצין המאשר"],
  ["GenerateOutputs (אופציונלי)", "TenderNumber, Want", "קובץ (זרם)", "כפתור \"הפק מסמכים\": טופס השמה ומכתבי המלצה, מנתונים שמורים בלבד (הלקוח שומר לפני הקריאה). בייצור בצד שרת"],
];


const T_NOTES = [
  ["טבלאות שהממשק מזין", "/MBT/HR_TND_CAND/ ו-/MBT/HR_TENDER/ מתעדכנות מממשק. הוספת שדות הזנה של הרמ\"ד לאותה טבלה מסכנת אותם: טעינה מחדש עם DELETE+INSERT או MODIFY מלא תמחק אותם. אין התייחסות למועמד או חברה שנוספו או הוסרו אחרי תחילת העבודה.", "טבלת Z נפרדת 1:1 באותו מפתח, או התחייבות כתובה של הממשק לעדכן רק את עמודותיו. הסרת מועמד כסימון ולא כמחיקה."],
  ["נעילה", "נעילת Enqueue רגילה אינה שורדת בין קריאות OData ללא מצב. GetOpenMode תופס נעילה (תופעת לוואי), ולכן חייבת להיות POST (שם מתאים יותר: OpenTender). שחרור בסגירת לשונית אינו אמין. אותו משתמש בשתי לשוניות לא הוגדר.", "טבלת נעילה עם תפוגה ושחרור ע\"י מנהל, כתיבה מותרת רק לבעל הנעילה (משתמש וסשן)."],
  ["שמירה", "$batch עם changeset, CSRF token, ETag ו-If-Match וטיפול ב-412. עדכון (MERGE) על שורת TenderCandRec שלא קיימת מחזיר 404. עדכון מחזיר 204, ולכן FinalScore, IntDate והניקוי שהשרת מבצע לא חוזרים ללקוח.", "REC כישות הניתנת ליצירה (או upsert בשרת). אחרי שמירה לקרוא מחדש או להחזיר את השורות."],
  ["FinishTender: אטומיות", "פעולה אחת בודקת, קובעת D ושולחת לממשקים. כישלון ממשק משאיר סטטוס לא עקבי. אין ניסיון חוזר בטוח.", "סטטוס ביניים או דגל \"נשלח\", רישום ללוג, ניסיון חוזר בטוח. להחליט על סדר ה-commit והשליחה."],
  ["הרשאות", "אין שיוך בין מכרז לרמ\"ד. כל מי שנכנס לשירות יכול לפתוח, לשמור, לסיים או לבטל כל מכרז. מסך 1 (חיפוש לפי ת\"ז או שם) חושף סיכומי ראיון ו\"עבד במשטרה\" ממכרזים אחרים. החלטה: אין אובייקט הרשאה נפרד. מתועד כסיכון.", "לפחות הרשאת הפעלת השירות ובדיקה בשכבת הנתונים ששייכת המשתמש למכרז. לשקול להוציא את מסך 1 מגרסה 1."],
  ["סכמת ה-OData", "בכל חמש הישויות sap:pageable=false, ולכן אין $top ו-$skip. ב-TenderHeader השדות filterable=false. ב-TenderCandFile כל השדות filterable=false, ו-ContentBase64 ללא MaxLength: קריאה לישות עלולה להחזיר את כל הקבצים.", "להפעיל pageable או לקבוע תקרה בשרת. לחסום קריאה לישות הקבצים בלי מפתח."],
  ["אינדקסים וביצועים", "מפתח CAND הוא TENDER+BID+CAND_ID. חיפוש לפי CandId (מסך 1, PrevTenderCount, PrevInterviewCount) ו-substringof על CandName דורשים אינדקס משני או סריקה מלאה. ספירות לכל מועמד ובדיקת PA בכל פתיחה הן N שאילתות.", "אינדקס משני על CAND_ID. ספירות בשאילתה אחת (GROUP BY). קריאת PA מרוכזת."],
  ["מפתח הקבצים", "המפתח (TenderNumber, BidNumber, CandId, DocumentName, DocumentType) ללא Doknr: שני מסמכים עם אותו שם וסוג מתנגשים.", "להוסיף Doknr, Dokvr ו-Doktl למפתח, או מזהה קובץ מחולל."],
  ["בדיקת PA", "ההנחה על PA0770 טעונה אימות (בלוקליזציה הישראלית מספר הזהות עשוי להיות שדה אחר, ובפורמט שונה). אין נרמול ת\"ז (אפסים מובילים), הגדרת \"משטרה\" (PA0001), או טיפול בקבלן ללא PERNR. כישלון בדיקה לא מוגדר.", "לאמת בלנדסקייפ. כישלון בדיקה = \"לא נבדק\" ולא \"לא עבד במשטרה\". ב-FinishTender לחשב מחדש בשרת."],
  ["טיפוסים", "INT1 מול מחרוזות במסך. PRIORITY מסוג NUMC מול ריק בקוד. CONFLICT_ACK בערך X מול ערך בוליאני. Timestamp DEC15 מול Edm.DateTime.", "Edm.Boolean למאפייני סימון, Edm.DateTime עם display-format, והמרה אחידה בשרת."],
  ["אבטחת מידע", "ת\"ז ושמות קבצים בכתובות (CandId='...') מגיעים ללוגים ולהיסטוריית הדפדפן. כתובת השירות ב-$metadata היא http. חסרה חסימת הצגת טבלאות Z (SE16).", "HTTPS, חסימת SE16 לטבלאות, ומדיניות שמירה לנתוני מועמדים."]
];

const kids = [];
kids.push(new D.Paragraph({ heading: D.HeadingLevel.TITLE, bidirectional: true, spacing: { after: 120 }, children: [rtl("בקשה לתוספות בשירות ה-OData MBT/ER_TENDER_SRV", { bold: true, size: 40 })] }));
kids.push(para("מסך UI5 לרמ\"ד: ראיון, ציונים, תעדוף והמלצה למועמדי הצעות מחיר במכרז. מסמך זה מפרט מה חסר בשירות ה-OData הקיים כדי שהמסך יעבוד מולו. הוא נכתב על בסיס ה-$metadata שנמסר (תאריך 2026-12-01) ומשלים את מסמך התכן של הטבלאות (tables-spec-for-developer-v2.docx).", { after: 80 }));
kids.push(para("שמות ה-Property מוצעים בסגנון הקיים (PascalCase באנגלית). עמודת \"שדה ABAP\" היא השם המקביל בטבלאות ה-Z. ניתן לשנות שמות, בתנאי שנעדכן את המתאם בצד המסך.", { after: 200 }));

kids.push(h1("1. מה קיים בשירות היום"));
kids.push(table(["ישות", "שדות", "הערה"], [
  ["TenderHeader", "TenderNumber (מפתח), Name", "כותרת מכרז"],
  ["TenderCompany", "TenderNumber, BidNumber (מפתחות), CompanyName", "ניווט מהכותרת: HeaderToCompanyNav"],
  ["TenderCandidate", "TenderNumber, BidNumber, CandId (מפתחות), CandName", "ניווט מההצעה: CompanyToCandidatesNav"],
  ["TenderCandFile", "TenderNumber, BidNumber, CandId, DocumentName, DocumentType (מפתחות), ContentBase64, Dokar, Doknr, Dokvr, Doktl", "ניווט מהמועמד: CandidateToFilesNav"],
  ["CandidateFileStreamData", "אותם מפתחות כמו TenderCandFile, Dokar, Doknr, Dokvr, Doktl", "זרם מדיה (HasStream)"]
], [2600, 6400, 3838]));
kids.push(gap());
kids.push(para("כל ה-EntitySets מוגדרים לקריאה בלבד (creatable / updatable / deletable = false) ואין Function Imports. המסך ממופה כבר לשדות הקיימים (TenderNumber, BidNumber, CandId, CandName, CompanyName, Name, ושדות הקבצים), והקבצים נפתחים דרך זרם המדיה. ContentBase64 לא נקרא: הוא כבד, והפתיחה נעשית דרך הזרם."));

kids.push(h1("2. TenderHeader: שדות להוספה"));
kids.push(table(FH, T_HEADER, FW));
kids.push(gap());
kids.push(para("ניווט חדש: HeaderToFilesNav אל TenderFile (קובץ סיכום המכרז). מכרז = משרה אחת, ולכן פרטי המשרה נמצאים בכותרת ולא בישות נפרדת."));

kids.push(h1("3. TenderCompany"));
kids.push(para("אין שדות חסרים (BidNumber ו-CompanyName קיימים). נדרש ניווט CompanyToFilesNav אל TenderFile, לקובץ הצעת המחיר של החברה. נתוני מחיר אינם נדרשים."));

kids.push(h1("4. TenderCandidate: שדות להוספה"));
kids.push(h2("4.1 הזנות הרמ\"ד (ניתנות לעדכון)"));
kids.push(table(FH, T_CAND_IN, FW));
kids.push(h2("4.2 נקבעים בשרת (קריאה בלבד)"));
kids.push(table(FH, T_CAND_SRV, FW));
kids.push(h2("4.3 מחושבים בקריאה (קריאה בלבד, לא נשמרים בטבלאות המכרז)"));
kids.push(table(FH, T_CAND_CALC, FW));
kids.push(gap());
kids.push(para("ניווט חדש: CandidateToRecNav אל TenderCandRec (1:1). \"חברות אחרות שהגישו את אותו מועמד באותו מכרז\" נגזר בצד המסך מנתוני אותו מכרז, ולכן אינו נדרש כשדה."));
kids.push(para("בדיקת HR: הבדיקה מתבצעת בצד שרת בעת פתיחת המכרז, לפי CandId מול טבלאות ה-PA. נדרש לאשר אילו טבלאות ושדות קובעים \"עבד במשטרה\" ואיך נקבעים יחידה ושנות שירות. ההנחה הראשונית: איתור לפי PA0770 וקריאה מ-PA0000, PA0001 ו-PA0002."));

kids.push(h1("5. TenderCandRec: ישות חדשה (פרטי מכתב המלצה)"));
kids.push(para("מפתח: TenderNumber, BidNumber, CandId (זהה למועמד). קשר 1:1. שורה נדרשת רק כשהמועמד בעדיפות 1-3. ישות הניתנת לעדכון."));
kids.push(table(FH, T_REC, FW));

kids.push(h1("6. קבצים"));
kids.push(table(FH, T_FILES, FW));

kids.push(h1("7. פעולות וישויות עזר"));
kids.push(table(["שם מוצע", "קלט", "פלט", "הערות"], T_ACT, [2400, 2600, 2800, 5038]));

kids.push(h1("8. נקודות טכניות לאישור"));
[
  "סינון: TenderCandidateSet צריך לתמוך ב-$filter לפי CandId (התאמה מדויקת) וב-substringof על CandName (חיפוש לפי שם, לפחות שתי אותיות). מסך 1 משתמש בכך: חיפוש לפי ת\"ז מציג את כל הגשות המועמד, וחיפוש לפי שם מציג רשימת התאמות (עד 20) לבחירה. אין טעינה של כל המועמדים. כרגע ה-$metadata אינו חוסם סינון על הישות, אך יש לאשר בפועל, כולל חיפוש בעברית.",
  "TenderCandFile: שדות הישות מסומנים filterable = false, ולכן המסך קורא את קבצי כל מועמד דרך CandidateToFilesNav עם $select (בלי ContentBase64). אם אפשר לאפשר סינון או expand עם $select ברמת הכותרת, נקטין את מספר הקריאות.",
  "שמירה: עדכון בשני הישויות (TenderCandidate ו-TenderCandRec) צריך להתבצע ב-changeset אחד של $batch, כך שהשמירה תהיה אטומית. נדרש ETag לזיהוי שינוי מקביל.",
  "הודעות שגיאה: פורמט אחיד של הודעות מהשרת (קוד, טקסט, שדה). המסך מציג הודעות ולידציה לפי מועמד.",
  "סוג Timestamp: להחליט אם Edm.DateTime או Edm.Decimal(15,0) (כמו CREATE_TIME הקיים). המסך יתאים את עצמו.",
  "ערכי Dokar: אם לא ייבנה FileCategory בשרת, נדרשת רשימה של ערכי Dokar לכל קטגוריה (קו\"ח, השכלה, נלווה, הצעת מחיר, סיכום).",
  "ההרשאות: משתמש שנכנס לאפליקציה רשאי לגשת לכולה. אין אובייקט הרשאה נפרד לסיכומי ראיון. גישה לנתוני HR (PA) דורשת הרשאת קריאה מתאימה למשתמש השירות."
].forEach(t => kids.push(bullet(t)));

kids.push(h1("9. כללי ולידציה (השרת חוזר עליהם ב-FinishTender)"));
[
  "מועמד נחשב \"הושלם\" כשכל ארבעת הציונים 1-10 וסיכום הראיון לא ריק.",
  "מועמד עם NoIntReason פטור מציונים וסיכום, ואינו יכול לקבל עדיפות.",
  "מועמד בעדיפות 1-3: IntMethod, EduFit, ExpFit ו-General חובה.",
  "מועמד שעבר במשטרה (FormerPolice) ומתועדף 1-3: נדרש ConflictAck.",
  "אין שני מועמדים באותה עדיפות 1-3 באותו מכרז.",
  "אותה ת\"ז בכמה הצעות (תרחיש חריג): ראיון מוזן תחת הצעה אחת בלבד, ובשורה האחרת ההזנה נחסמת והיא פטורה מוולידציה. אם הוזן ראיון ביותר מהצעה אחת, FinishTender נכשל עד שיישאר ראיון אחד.",
  "חבילת המכרז אינה משתנה אחרי הפתיחה, ואין חזרה מ-D או C בממשק (שינוי סטטוס ידני בטבלת המכרז).",
  "FinalScore = ממוצע SCORE_PROF, SCORE_PERS, SCORE_EXP ו-SCORE_IMPR, מעוגל לשתי ספרות. אם אחד מהם 0, FinalScore = 0.",
  "כתיבה ל-TenderCandidate ול-TenderCandRec מותרת רק למשתמש שמחזיק בנעילה, ורק כש-Status ריק."
].forEach(t => kids.push(bullet(t)));

kids.push(h1("10. הערות מקצועיות לפני פיתוח"));
kids.push(para("נקודות שעלו בסקירת הפרויקט ודורשות החלטה או הגדרה בצד השרת."));
kids.push(table(["נושא", "הערה", "המלצה"], T_NOTES, [2200, 6600, 4038]));

kids.push(h1("11. סיכום כמותי"));
kids.push(table(["ענף", "שדות חסרים", "ישויות, ניווטים ופעולות חדשים"], [
  ["TenderHeader", "12", "ניווט HeaderToFilesNav"],
  ["TenderCompany", "0", "ניווט CompanyToFilesNav"],
  ["TenderCandidate", "21 (8 הזנות, 7 שרת, 6 מחושבים)", "ניווט CandidateToRecNav"],
  ["TenderCandRec", "9", "ישות חדשה"],
  ["קבצים", "FileCategory", "ישות חדשה TenderFile"],
  ["פעולות ועזר", "-", "GetOpenMode, ReleaseLock, FinishTender, CancelTender, CodeValueSet, CurrentUser, ו-GenerateOutputs אופציונלית"]
], [3000, 4600, 5238]));

const doc = new D.Document({
  creator: "מסמך בקשה", title: "בקשה לתוספות בשירות OData MBT/ER_TENDER_SRV",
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
  let x = await zip.file("word/document.xml").async("string");
  x = x.includes("<w:docGrid") ? x.replace(/<w:docGrid/g, "<w:bidi/><w:docGrid") : x.replace(/<\/w:sectPr>/g, "<w:bidi/></w:sectPr>");
  zip.file("word/document.xml", x);
  let st = await zip.file("word/styles.xml").async("string");
  if (st.includes("<w:rPrDefault>")) st = st.replace(/<w:rPrDefault>\s*<w:rPr>/, "<w:rPrDefault><w:rPr><w:lang w:val=\"he-IL\" w:bidi=\"he-IL\"/>");
  zip.file("word/styles.xml", st);
  let se = await zip.file("word/settings.xml").async("string");
  if (!se.includes("themeFontLang")) se = se.replace("</w:compat>", "</w:compat><w:themeFontLang w:val=\"he-IL\" w:bidi=\"he-IL\"/>");
  zip.file("word/settings.xml", se);
  const clean = new JSZip();
  for (const n of Object.keys(zip.files)) { if (!zip.files[n].dir) clean.file(n, await zip.files[n].async("nodebuffer"), { createFolders: false }); }
  buf = await clean.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  fs.writeFileSync(OUT, buf);
  const xml = await (await JSZip.loadAsync(buf)).file("word/document.xml").async("string");
  console.log("written", buf.length, "tables", (xml.match(/<w:tbl>/g) || []).length, "bidiVisual", (xml.match(/<w:bidiVisual/g) || []).length);
  const bad = (xml.match(/<w:pPr>(?:(?!<\/w:pPr>).)*<w:bidi\/>(?:(?!<\/w:pPr>).)*<w:jc [^>]*>/g) || []).length;
  console.log("bidi paragraphs with jc:", bad);
})();
