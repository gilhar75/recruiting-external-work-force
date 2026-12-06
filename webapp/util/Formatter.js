/**
 * @fileoverview Formatters לשימוש ב-Views (מוצמד ב-controller כ-formatter).
 * כל הפונקציות כאן טהורות (ללא this) - טקסטים הדורשים i18n נמצאים כ-formatters ב-Controller.
 */
sap.ui.define([], function () {
  "use strict";

  /** האם טקסט ריק (כולל רווחים בלבד). */
  function isBlank(s) {
    return s === null || s === undefined || String(s).trim() === "";
  }

  return {
    /**
     * כותרת עדיפות להצגה.
     * @param {string} sPriority "" או "1".."N"
     * @returns {string} "-" אם אין תעדוף, אחרת המספר.
     */
    priorityText: function (sPriority) {
      return sPriority ? sPriority : "-";
    },

    /** ציון סופי להצגה: "-" אם טרם חושב. */
    scoreText: function (fScore) {
      return fScore === null || fScore === undefined ? "-" : String(fScore);
    },

    /** חיווי "הושלם"/"בעבודה" לפי דגל הרמ"ד. */
    finishedState: function (bFinished) {
      return bFinished ? "Success" : "Warning";
    },

    /**
     * שם סוג קובץ להצגה (קרוסלת הקבצים).
     * TODO: מעבר ל-i18n אם יתווספו סוגי מסמכים נוספים מ-DMS.
     */
    fileTypeText: function (sType) {
      return { CV: "קורות חיים", EDUCATION: "השכלה", BID: "הצעת מחיר", SUPPORTING: "מסמך נלווה" }[sType] || sType || "";
    },

    /** אייקון לפי סוג קובץ. */
    fileIcon: function (sType) {
      return {
        CV: "sap-icon://person-placeholder",
        EDUCATION: "sap-icon://study-leave",
        BID: "sap-icon://money-bills",
        SUPPORTING: "sap-icon://attachment"
      }[sType] || "sap-icon://document";
    },

    /** ציון ממוצע חברה: "-" כשאין. */
    avgText: function (f) {
      return f === null || f === undefined ? "-" : String(f);
    },

    /**
     * ValueState של ציון בטבלה: שגיאה רק אחרי ניסיון "סיים" ורק כשהציון חסר.
     * @param {boolean} bShowErrors האם הופעלה הצגת שגיאות.
     * @param {string} sScore ערך הציון ("" = חסר).
     */
    scoreState: function (bShowErrors, sScore, sNotInterviewedReason) {
      if (sNotInterviewedReason) { return "None"; } // מועמד שלא רואיין פטור מציונים
      return bShowErrors && (isBlank(sScore) || String(sScore) === "0") ? "Error" : "None"; // 0 = לא הוזן
    },

    /**
     * ValueState של שדה טקסט חובה.
     * @param {boolean} bShowErrors
     * @param {boolean} bRequired האם השדה חובה.
     * @param {string} sValue
     */
    requiredState: function (bShowErrors, bRequired, sValue) {
      return bShowErrors && bRequired && isBlank(sValue) ? "Error" : "None";
    },

    /** אייקון סטטוס סיכום ראיון בטבלה. */
    summaryIcon: function (sSummary, sNotInterviewedReason) {
      if (sNotInterviewedReason) { return "sap-icon://decline"; } // לא רואיין: אין סיכום
      return isBlank(sSummary) ? "sap-icon://alert" : "sap-icon://accept";
    },

    /** צבע אייקון סיכום ראיון. */
    summaryColor: function (sSummary, sNotInterviewedReason) {
      if (sNotInterviewedReason) { return "Neutral"; }
      return isBlank(sSummary) ? "Critical" : "Positive";
    },

    /** מצב תג סטטוס המכרז: הושלם = ירוק, בוטל = אדום, אחרת (בעבודה) = כתום. */
    tenderStatusState: function (sStatus, bRamadFinished) {
      if (sStatus === "C") { return "Error"; }
      return sStatus === "D" || bRamadFinished ? "Success" : "Warning";
    },

    /** מצב ProgressIndicator: ירוק כשהכול הושלם, אחרת ניטרלי. */
    progressState: function (iDone, iTotal) {
      return iTotal > 0 && iDone === iTotal ? "Success" : "None";
    }
  };
});
