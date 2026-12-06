/**
 * @fileoverview שמירת טיוטה מקומית (localStorage) - תחליף זמני ל"שמירה שוטפת".
 *
 * נשמרים רק שדות שהמשתמש מזין (עדיפות, ציונים, סיכום, אישור ניגוד עניינים, ערכי שדות המלצה),
 * לפי מפתח שורה (חברה + ת"ז). נתוני המכרז עצמם לא נשמרים - הם נטענים מחדש מהמקור.
 *
 * כל הגישה ל-localStorage עטופה ב-try/catch: במצב פרטי / חסימת אחסון / מכסה מלאה האפליקציה
 * ממשיכה לעבוד ללא טיוטה.
 *
 * TODO: להחליף בשמירה בשרת (טבלת Z טיוטה לפי מכרז + משתמש). ראה config.DRAFT_ENABLED.
 * TODO: אבטחת מידע - סיכומי ראיון הם מידע רגיש; אישור לשמירה בדפדפן נדרש ברשת הסגורה.
 */
sap.ui.define([
  "pol/tech/tender/model/config",
  "pol/tech/tender/util/InterviewLogic"
], function (config, InterviewLogic) {
  "use strict";

  var DRAFT_VERSION = 1;

  function storageKey(sTenderId) { return config.DRAFT_STORAGE_PREFIX + sTenderId; }

  return {

    /**
     * תמונת מצב של ההזנות (ללא כתיבה לאחסון). משמשת גם לשמירה וגם לשחזור בזיכרון אחרי יציאה בלי שמירה.
     * @param {Object[]} aCandidates
     * @returns {{version:number, savedAt:number, rows:Object}}
     */
    snapshot: function (aCandidates) {
      var oRows = {};
      aCandidates.forEach(function (c) {
        var fields = function (a) {
          var o = {};
          ((a || [])).forEach(function (f) { o[f.key] = f.value; });
          return o;
        };
        oRows[InterviewLogic.candidateKey(c)] = {
          priority: c.priority,
          conflictAck: !!c.conflictAck,
          notInterviewedReason: c.notInterviewedReason || "",
          summary: c.interview.summary,
          scores: c.interview.scores,
          interviewFields: fields(c.recommendation && c.recommendation.interviewFields),
          documentFields: fields(c.recommendation && c.recommendation.documentFields)
        };
      });
      return { version: DRAFT_VERSION, savedAt: Date.now(), rows: oRows };
    },

    /**
     * שומר טיוטה (תחליף פיתוח לשמירה בשרת).
     * @param {string} sTenderId
     * @param {Object[]} aCandidates מועמדי המכרז (מהמודל).
     * @returns {number|null} חותמת זמן השמירה (ms), או null אם נכשל/כבוי.
     */
    save: function (sTenderId, aCandidates) {
      if (!config.DRAFT_ENABLED || !sTenderId) { return null; }
      var oSnap = this.snapshot(aCandidates);
      try {
        window.localStorage.setItem(storageKey(sTenderId), JSON.stringify(oSnap));
        return oSnap.savedAt;
      } catch (e) {
        return null;
      }
    },

    /**
     * טוען טיוטה שמורה.
     * @param {string} sTenderId
     * @returns {{savedAt:number, rows:Object}|null} null אם אין / לא תקין.
     */
    load: function (sTenderId) {
      if (!config.DRAFT_ENABLED || !sTenderId) { return null; }
      try {
        var o = JSON.parse(window.localStorage.getItem(storageKey(sTenderId)));
        return o && o.version === DRAFT_VERSION && o.rows ? o : null;
      } catch (e) {
        return null;
      }
    },

    /** מוחק טיוטה (אחרי "סיים"/"בטל מכרז"/"מחק טיוטה"). */
    clear: function (sTenderId) {
      try { window.localStorage.removeItem(storageKey(sTenderId)); } catch (e) { /* ללא אחסון */ }
    },

    /**
     * מחיל טיוטה על רשימת מועמדים (מעדכן במקום). שורות שאינן בטיוטה לא משתנות;
     * שורות בטיוטה שאינן במכרז (השתנה המכרז מאז) מתעלמים מהן.
     * ערכים לא תקינים (עדיפות מחוץ לטווח וכד') נדחים.
     *
     * @param {Object[]} aCandidates
     * @param {{rows:Object}} oDraft
     * @returns {number} מספר השורות שעודכנו.
     */
    apply: function (aCandidates, oDraft) {
      var iApplied = 0;
      var applyFields = function (aFields, oVals) {
        (aFields || []).forEach(function (f) {
          if (oVals && typeof oVals[f.key] === "string") { f.value = oVals[f.key]; }
        });
      };
      aCandidates.forEach(function (c) {
        var r = oDraft.rows[InterviewLogic.candidateKey(c)];
        if (!r) { return; }
        var sPriority = String(r.priority === undefined || r.priority === null ? "" : r.priority);
        var n = Number(sPriority);
        c.priority = sPriority === "" || (Number.isInteger(n) && n >= 1 && n <= config.PRIORITY_LEVELS) ? sPriority : "";
        c.conflictAck = !!r.conflictAck;
        c.notInterviewedReason = typeof r.notInterviewedReason === "string" ? r.notInterviewedReason : "";
        c.interview.summary = typeof r.summary === "string" ? r.summary : "";
        config.INTERVIEW_PARAMS.forEach(function (p) {
          var v = r.scores ? r.scores[p.key] : "";
          var nv = Number(v);
          // ציון תקף: מספר שלם בטווח; כל ערך אחר = לא הוזן (0)
          c.interview.scores[p.key] = v !== undefined && v !== null && String(v) !== "" && Number.isInteger(nv) &&
            nv >= config.SCORE_MIN && nv <= config.SCORE_MAX ? String(nv) : "0";
        });
        InterviewLogic.ensureRecommendationFields(c);
        applyFields(c.recommendation.interviewFields, r.interviewFields);
        applyFields(c.recommendation.documentFields, r.documentFields);
        c.interview.finalScore = InterviewLogic.calculateFinalScore(c.interview.scores);
        iApplied++;
      });
      return iApplied;
    }
  };
});
