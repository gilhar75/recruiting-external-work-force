/**
 * [לא בשימוש כרגע: אין הפניה אליו מהקוד. נשמר כתיעוד לבדיקת ה-HR שתתבצע בצד שרת]
 * @fileoverview בדיקת ת"ז מועמד מול HR: האם קיים תיעוד לת"ז זו (עובד משטרה בעבר, תיעוד קודם).
 *
 * הבדיקה מתבצעת בעת הכניסה לאפליקציה (פתיחת המכרז), לפי ת"ז כל מועמד, מול טבלאות ה-PA ב-HR (בצד שרת).
 * התוצאה (עבר במשטרה, פרטי שירות) מוצגת לקריאה בלבד ואינה נשמרת בטבלאות המכרז.
 *
 * כרגע STUB: מחזיר תשובה מנתוני הדמו (personBackground ב-mockData.json), ללא גישה למערכת HR.
 *
 * מימוש עתידי (ב-OData / ABAP, לא בלקוח):
 *   1. איתור PERNR לפי ת"ז: PA0770-PERID (infotype 0770, "נתוני זהות").
 *   2. אם נמצא PERNR: קריאה מ-PA0000 (פעולות/סטטוס תעסוקה), PA0001 (שיוך ארגוני) ו-PA0002 (נתונים אישיים)
 *      לקביעת עובד לשעבר, יחידה, ותאריכי שירות.
 *   3. החזרת דגל + פרטי שירות מינימליים בהתאם להרשאות (אובייקט הרשאה ZHR_TNDBG).
 *
 * TODO: גישה לנתוני HR אמיתיים ברשת הסגורה, ומי רשאי לראות יחידה ושנות שירות - דורשים אישור מפורש (ראה docs/open-points.md).
 */
sap.ui.define([], function () {
  "use strict";

  return {
    /**
     * @param {string} sIdNumber ת"ז מועמד.
     * @param {Object} oRaw נתוני ה-Mock הגולמיים (מכילים personBackground).
     * @returns {Promise<{idNumber:string, hasRecord:boolean, formerPolice:boolean, details:string, source:string}>}
     */
    checkPerson: function (sIdNumber, oRaw) {
      var oBg = ((oRaw && oRaw.personBackground) || {})[sIdNumber];
      return Promise.resolve({
        idNumber: sIdNumber,
        hasRecord: !!oBg,
        formerPolice: !!(oBg && oBg.formerPolice),
        details: oBg && oBg.formerPoliceDetails
          ? oBg.formerPoliceDetails.unit + " (" + oBg.formerPoliceDetails.fromYear + "-" + oBg.formerPoliceDetails.toYear + ")"
          : "",
        source: "MOCK"
      });
    }
  };
});
