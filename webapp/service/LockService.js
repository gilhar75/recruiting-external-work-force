/**
 * @fileoverview מצב פתיחת המכרז: עריכה או תצוגה בלבד, לפי נעילה שמנוהלת ב-SAP.
 *
 * החוזה מול השרת (שירות OData): בפתיחת מכרז ה-UI קורא ל-GetOpenMode ומקבל
 *   { mode: "EDIT" | "DISPLAY", message: <טקסט להצגה>, holder: <שם>, since: <חותמת זמן> }.
 * ב-EDIT הנעילה נתפסה עבור המשתמש. ב-DISPLAY ההודעה (message) מוצגת למשתמש כפי שהתקבלה, והמסך לקריאה בלבד.
 * ביציאה מהמסך ה-UI קורא ל-ReleaseLock. ה-UI אינו מנהל תפוגה או חידוש: זה באחריות SAP.
 *
 * המימוש כאן הוא תחליף לפיתוח בלבד: מדמה את השרת באמצעות localStorage (פועל בין לשוניות
 * של אותו דפדפן). בייצור יוחלף כולו בקריאות OData.
 */
sap.ui.define([
  "pol/tech/tender/model/config"
], function (config) {
  "use strict";

  /** מזהה השיחה הנוכחית (לשונית). */
  var SESSION_ID = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function key(sTenderId) { return config.LOCK_STORAGE_PREFIX + sTenderId; }

  function read(sTenderId) {
    try {
      var s = window.localStorage.getItem(key(sTenderId));
      return s ? JSON.parse(s) : null;
    } catch (e) { return null; }
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  return {

    /**
     * מבקש לפתוח מכרז ומחזיר את מצב הפתיחה.
     * @param {string} sTenderId
     * @param {string} sUserName שם הרמ"ד המחובר.
     * @returns {Promise<{mode:string, message:string, holder:string, since:number}>}
     */
    getOpenMode: function (sTenderId, sUserName) {
      var oCur = read(sTenderId);
      if (oCur && oCur.expires > Date.now() && oCur.session !== SESSION_ID) {
        var d = new Date(oCur.since);
        return Promise.resolve({
          mode: "DISPLAY",
          holder: oCur.user,
          since: oCur.since,
          message: "המכרז נמצא כעת בעריכה של " + oCur.user + " (מ-" + pad(d.getHours()) + ":" + pad(d.getMinutes()) +
            "). המסך מוצג לקריאה בלבד."
        });
      }
      var iSince = (oCur && oCur.session === SESSION_ID && oCur.since) || Date.now();
      try {
        window.localStorage.setItem(key(sTenderId), JSON.stringify({
          user: sUserName, session: SESSION_ID, since: iSince, expires: Date.now() + config.LOCK_TTL_MS
        }));
      } catch (e) { /* ללא אחסון: ללא נעילה */ }
      return Promise.resolve({ mode: "EDIT", message: "", holder: sUserName, since: iSince });
    },

    /** משחרר את הנעילה (רק אם היא שלנו). סינכרוני כדי שיעבוד גם בסגירת לשונית. */
    release: function (sTenderId) {
      var oCur = read(sTenderId);
      if (oCur && oCur.session === SESSION_ID) {
        try { window.localStorage.removeItem(key(sTenderId)); } catch (e) { /* התעלמות */ }
      }
    }
  };
});
