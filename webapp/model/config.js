/**
 * @fileoverview קונפיגורציה מרכזית של לוגיקת המסך.
 * כל מה שעשוי להשתנות בעקבות הבהרות (ציונים, תעדוף, שדות המלצה) מרוכז כאן,
 * כדי שניתן יהיה להתאים בלי לגעת ב-Controllers.
 */
sap.ui.define([], function () {
  "use strict";

  var cfg = {
    /**
     * פרמטרי הראיון (3-4 לפי הדרישה, כרגע 4).
     * key = שם השדה ב-interview.scores. i18nKey = כותרת העמודה.
     * שים לב: ה-View (TenderCandidates.view.xml) מגדיר כרגע 4 עמודות קבועות באותם מפתחות.
     * TODO: בעת שינוי מספר הפרמטרים - לעדכן גם את ה-View (או לעבור לעמודות דינמיות).
     */
    INTERVIEW_PARAMS: [
      { key: "professional", i18nKey: "colScore1" },
      { key: "personal", i18nKey: "colScore2" },
      { key: "experience", i18nKey: "colScore3" },
      { key: "impression", i18nKey: "colScore4" }
    ],

    /**
     * סטטוס מועמד שלא רואיין (בטופס ההשמה מסומן "-" עם הערה): הסיר מועמדות / לא הופיע / לא מתאים לפי קו"ח.
     * TODO: לאשר רשימה מול אוריאל.
     */
    NOT_INTERVIEWED_REASONS: [
      { key: "WITHDREW", text: "הסיר מועמדות" },
      { key: "NO_SHOW", text: "לא הופיע לראיון" },
      { key: "CV_REJECTED", text: "לא מתאים לפי קורות החיים" },
      { key: "PRIOR_FAILED", text: "נכשל בהליך קודם" },
      { key: "OTHER", text: "אחר" }
    ],

    /**
     * טווח הציונים בכל פרמטר (DropBox). הערך 0 פירושו "לא הוזן" (כך נשמר בטבלה), והציון התקף הוא 1-10.
     */
    SCORE_MIN: 1,
    SCORE_MAX: 10,

    /** מספר ספרות אחרי הנקודה בציון הסופי. */
    FINAL_SCORE_DECIMALS: 2,

    /**
     * מספר רמות התעדוף הזמינות בבחירה.
     * אושר: עדיפויות 1-3 בלבד (כולן "גבוהות", ראה HIGH_PRIORITY_MAX).
     */
    PRIORITY_LEVELS: 3,

    /** עדיפות 1..HIGH_PRIORITY_MAX נחשבת "גבוהה" ומחייבת שדות המלצה. */
    HIGH_PRIORITY_MAX: 3,

    /**
     * האם אסור ששני מועמדים יקבלו אותה עדיפות גבוהה (1-3).
     * TODO: הנחת עבודה - לא נאמר במפורש בדרישה. לאשר ולהחליט (false = ביטול הבדיקה).
     */
    UNIQUE_HIGH_PRIORITY: true,

    /**
     * האם מועמד שעבד במשטרה בעבר ומתועדף 1-3 מחייב אישור מפורש של הרמ"ד
     * ("נבדק ניגוד עניינים / תנאי העסקה") לפני "סיים".
     * TODO: הנחת עבודה מתהליך הגיוס - לא נאמרה בדרישה. לאשר מול הגורם המקצועי (ביטחון/משאבי אנוש)
     *       ולהגדיר מה בדיוק נדרש (הצהרה, אישור כתוב, בדיקה מול גורם אחר). false = ביטול הכלל.
     */
    FORMER_POLICE_REQUIRES_ACK: true,

    /**
     * האם אותה ת"ז רשאית לקבל עדיפות 1-3 ביותר משורה אחת (הוגשה ע"י שתי חברות באותו מכרז).
     * false = חסימה ב"סיים" (לא ממליצים על אותו אדם פעמיים דרך שתי חברות).
     * TODO: הנחת עבודה - לאשר מול ועדת המכרזים (ייתכן שנדרש לבחור את החברה לפי הצעת המחיר).
     */
    ALLOW_SAME_CANDIDATE_HIGH_PRIORITY_TWICE: false,

    /** סטטוסי מכרז (tender.status): ריק = לא הושלם, D = הושלם, C = בוטל. ב-D וב-C המסך לקריאה בלבד. */
    LOCKED_TENDER_STATUSES: ["D", "C"],

    /**
     * שמירת טיוטה מקומית (localStorage) כתחליף זמני ל"שמירה שוטפת".
     * TODO: הדרישה מציינת "שמירה שוטפת" אך לא הוגדר היכן נשמרת. localStorage הוא פתרון זמני בלבד:
     *   (1) הנתונים נשמרים בדפדפן של המחשב המקומי - נדרש אישור אבטחת מידע לשמירת סיכומי ראיון ברשת סגורה;
     *   (2) אין שיתוף בין מחשבים/משתמשים; (3) להחליף בשמירה בשרת (טבלת Z טיוטה) כשתוגדר.
     * DRAFT_ENABLED=false מבטל את השמירה המקומית לגמרי.
     */
    DRAFT_ENABLED: true,
    DRAFT_STORAGE_PREFIX: "pol.tech.tender.draft.",

    /**
     * הפקת מסמכים (טופס השמה, מכתבי המלצה) דרך שרת הפיתוח (tools/outputs). בייצור ההפקה בצד שרת (ABAP / Adobe Forms),
     * ולכן false מסתיר את הכפתור עד שיוגדר שירות אמיתי.
     */
    OUTPUTS_ENABLED: true,

    /**
     * מצב פתיחה (עריכה/תצוגה) לפי נעילה שמנוהלת ב-SAP (ראה service/LockService.js).
     * LOCK_STORAGE_PREFIX ו-LOCK_TTL_MS משמשים רק את מימוש הפיתוח המקומי.
     * LOCK_ENABLED=false מבטל את הבדיקה.
     */
    /**
     * מקור הנתונים. false = Mock מקומי (model/mockData.json). true = שירות OData MBT/ER_TENDER_SRV
     * דרך service/ODataTenderService.js. הכתובת יחסית לאפליקציה (באותו שרת SAP, או דרך proxy בפיתוח).
     */
    ODATA_ENABLED: false,
    ODATA_SERVICE_URL: "/sap/opu/odata/MBT/ER_TENDER_SRV/",

    /**
     * קטגוריית קובץ במסך (CV / EDUCATION / SUPPORTING / BID) לפי Dokar (סוג מסמך ב-DMS, 3 תווים).
     * ריק עד שיוגדרו ערכי Dokar בפועל. קובץ שאינו ברשימה מוצג כ"מסמך נלווה". דוגמה: { "CV": "CV", "EDU": "EDUCATION" }.
     */
    FILE_CATEGORY_BY_DOKAR: {},

    LOCK_ENABLED: true,
    LOCK_STORAGE_PREFIX: "pol.tech.tender.lock.",
    LOCK_TTL_MS: 8 * 60 * 60 * 1000,

    /**
     * תבנית שדות המלצה - שדות ראיון שישתלו במכתב ההמלצה.
     * TODO (יואל): לעדכן לפי המבנה המדויק כשיתקבלו מסמכי ההמלצה לדוגמה.
     * required=true - חובה למלא בעת "סיים" למועמד בעדיפות 1-3.
     * multiline=true - TextArea, אחרת Input.
     */
    /* שדות מכתב ההמלצה לפי הדוגמה "מכתב המלצה למכרז-ועדת השמה". שדות שנגזרים ממכרז/מועמד/מראיין
       (תאריך, מספר מכרז, שם, ת"ז, פרטי משרה) אינם בתבנית זו - ראה FinishService.buildRecommendationLetterData. */
    RECOMMENDATION_INTERVIEW_FIELDS: [
      { key: "interviewMethod", label: "אופן ביצוע הראיון", required: true, multiline: false,
        options: [{ key: "1", text: "אישי" }, { key: "2", text: "טלפוני" }, { key: "3", text: "וידאו" }] },
      { key: "educationFit", label: "התרשמות - התאמת השכלה לדרישת המכרז", required: true, multiline: true },
      { key: "experienceFit", label: "התרשמות - התאמת ניסיון לדרישות המכרז", required: true, multiline: true },
      { key: "examResults", label: "התרשמות - תוצאות בחינה (אם רלוונטי)", required: false, multiline: true },
      { key: "teamwork", label: "התרשמות - עבודת צוות (אם רלוונטי)", required: false, multiline: true },
      { key: "remarks", label: "הערות", required: false, multiline: true },
      { key: "general", label: "כללי", required: true, multiline: true }
    ],

    /**
     * שדות נוספים במסמך ההמלצה. פרטי המראיין והקצין המאשר אינם מוזנים:
     * הם פרטי הרמ"ד, המשתמש המחובר (service/UserService.getCurrentUser).
     * TODO (אוריאל): לוודא שהקצין המאשר הוא אכן אותו משתמש (במכתב נדרשת דרגת סנ"צ לפחות).
     */
    RECOMMENDATION_DOCUMENT_FIELDS: []
  };

  return cfg;
});
