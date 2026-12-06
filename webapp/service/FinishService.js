/**
 * @fileoverview שירות פעולות סיום/ביטול מול המערכת הלוגיסטית והפלטים.
 * כל הפונקציות כאן הן STUBS שמחזירים Promise ומדפיסים ללוג בלבד.
 *
 * ממשקים ואחריות (מול אליצור / TIPCO / יואל) טרם אושרו סופית - ראה README, סעיף "פערים".
 * כל שלב מבודד בפונקציה נפרדת, כדי שניתן יהיה להחליף אותו בנפרד כשיוגדר מי אחראי עליו.
 */
sap.ui.define([
  "pol/tech/tender/util/InterviewLogic",
  "pol/tech/tender/model/config"
], function (InterviewLogic, config) {
  "use strict";

  function stub(sName, oPayload) {
    // eslint-disable-next-line no-console
    console.info("[FinishService STUB] " + sName, oPayload);
    return Promise.resolve({ step: sName, ok: true });
  }

  /** תיאור סיבת אי-ראיון לפי הקוד (במסמך מופיע התיאור, לא הקוד). */
  function notInterviewedText(sCode) {
    var o = (config.NOT_INTERVIEWED_REASONS || []).filter(function (r) { return r.key === sCode; })[0];
    return o ? o.text : (sCode || "");
  }

  /** ערך שדה המלצה לפי מפתח (מחפש ברשימות interviewFields ו-documentFields). */
  function fieldValue(oCand, sKey) {
    var oRec = oCand.recommendation || {};
    var aAll = (oRec.interviewFields || []).concat(oRec.documentFields || []);
    var oF = aAll.filter(function (f) { return f.key === sKey; })[0];
    if (!oF) { return ""; }
    // שדה עם רשימת קודים: במסמך מופיע התיאור, לא הקוד
    var oOpt = (oF.options || []).filter(function (o) { return o.key === oF.value; })[0];
    return oOpt ? oOpt.text : oF.value;
  }

  return {

    /**
     * בונה את נתוני "טופס המלצה לאיוש" (xlsx) לפי הדוגמה "עותק של טופס המלצה לאיוש".
     * פונקציה טהורה: מחזירה אובייקט בלבד. יצירת קובץ ה-xlsx מהתבנית (templates/placement-form.template.xlsx): tools/outputs (שלב פיתוח בלבד).
     * מועמד בעדיפות 1 = "עדיפות א'", עדיפות 2 = "עדיפות ב'" , עדיפות 3 = "עדיפות ג'". שלוש העדיפויות מופיעות בהערה ובסיכום ההמלצות בתחתית הטופס.
     *
     * @param {Object} oTender נתוני המכרז (tenderId, positionDetails).
     * @param {Object[]} aCandidates כל המועמדים (שורה = חברה + ת"ז), עם companyName.
     * @param {Object} oSigner { name, role, date } - הרמ"ד החותם.
     * עמודות המחיר שבתבנית המקורית (מחיר שעה, ציון משוקלל כולל מחיר, מחיר מינימלי, משקל מחיר)
     * אינן רלוונטיות לתהליך ולכן אינן מאוכלסות.
     * @returns {Object} { title, rows[], receivedCount, recommendedA[], recommendedB[], recommendedC[], signer }
     */
    buildPlacementFormData: function (oTender, aCandidates, oSigner) {
      var aRows = aCandidates.map(function (c) {
        var oSraw = (c.interview && c.interview.scores) || {};
        var oS = {};
        Object.keys(oSraw).forEach(function (k) { oS[k] = String(oSraw[k]) === "0" ? "" : oSraw[k]; }); // 0 = לא הוזן: ריק בטופס
        var fFinal = InterviewLogic.calculateFinalScore(oS);
        return {
          candidateName: c.fullName,
          companyName: c.companyName,
          professional: oS.professional, personal: oS.personal,
          experience: oS.experience, impression: oS.impression,
          weightedAverage: fFinal,
          remarks: notInterviewedText(c.notInterviewedReason) || (c.priority === "1" ? "עדיפות א'" : c.priority === "2" ? "עדיפות ב'" : c.priority === "3" ? "עדיפות ג'" : "")
        };
      });
      function names(sPriority) {
        return aCandidates.filter(function (c) { return String(c.priority) === sPriority; })
          .map(function (c) { return c.fullName; });
      }
      return {
        tenderId: oTender.tenderId,
        title: "המלצה לאיוש משרה עפ\"י בקשה מס' " + oTender.tenderId,
        rows: aRows,
        receivedCount: aCandidates.length,
        recommendedA: names("1"),
        recommendedB: names("2"),
        recommendedC: names("3"),
        signer: oSigner || {}
      };
    },

    /**
     * בונה את נתוני מכתב ההמלצה (docx) למועמד אחד לפי "מכתב המלצה למכרז-ועדת השמה".
     * שדות ממכרז/מועמד נגזרים; שדות הטקסט מגיעים משדות ההמלצה שהוזנו (config.RECOMMENDATION_*).
     * יצירת קובץ ה-docx מהתבנית (templates/recommendation-letter.template.docx): tools/outputs (שלב פיתוח בלבד).
     *
     * @param {Object} oTender נתוני המכרז.
     * @param {Object} oCand המועמד.
     * @param {string} sDate תאריך המכתב.
     * @param {Object} oUser הרמ"ד המחובר (UserService.getCurrentUser): פרטי המראיין והקצין המאשר.
     * @returns {Object}
     */
    buildRecommendationLetterData: function (oTender, oCand, sDate, oUser) {
      oUser = oUser || {};
      var oPos = oTender.positionDetails || {};
      var aName = String(oCand.fullName || "").split(" ");
      return {
        tenderId: oTender.tenderId,
        date: sDate,
        subject: "מכתב המלצה עבור מכרז מספר " + oTender.tenderId,
        interviewee: { firstName: aName[0], lastName: aName.slice(1).join(" "), idNumber: oCand.idNumber },
        tender: {
          projectName: oPos.projectName, scopePercent: oPos.scopePercent,
          // "היקף משרה" כפי שמוצג במכתב: 100% = "מלאה", אחרת אחוז
          scope: oPos.scopePercent === undefined || oPos.scopePercent === null || oPos.scopePercent === "" ? "" :
            (Number(oPos.scopePercent) === 100 ? "מלאה" : oPos.scopePercent + "%"),
          clusterLevel: [oPos.cluster, oPos.level].filter(Boolean).join(" "), roleName: oPos.roleName
        },
        interviewMethod: fieldValue(oCand, "interviewMethod"),
        educationFit: fieldValue(oCand, "educationFit"),
        experienceFit: fieldValue(oCand, "experienceFit"),
        examResults: fieldValue(oCand, "examResults"),
        teamwork: fieldValue(oCand, "teamwork"),
        remarks: fieldValue(oCand, "remarks"),
        general: fieldValue(oCand, "general"),
        interviewer: { name: oUser.name, role: oUser.role, dept: oUser.dept, phone: oUser.phone },
        approver: { name: oUser.name, role: oUser.role, rank: oUser.rank, dept: oUser.dept, phone: oUser.phone }
      };
    },

    /**
     * הפקת מסמכי הפלט (טופס השמה xlsx/pdf, מכתבי המלצה docx/pdf) כקבצים להורדה. פעולה משנית, אינה חלק מרצף "סיים" ואינה שולחת דבר.
     *
     * שלב פיתוח בלבד: קורא ל-endpoint של שרת הפיתוח המקומי (tools/dev-server.js -> tools/outputs).
     * בייצור ההפקה תתבצע בצד שרת (ABAP / Adobe Forms או דומה) - כאן יוחלף רק ה-URL / הקריאה (OData / שירות).
     *
     * @param {string} sTenderId
     * @param {Object[]} aCandidates המועמדים הנוכחיים במסך (כולל הזנות שטרם נשלחו)
     * @param {Object} oWant { placementXlsx, placementPdf, lettersDocx, lettersPdf } (true/false)
     * @returns {Promise<{files:Object[], skipped:Object[], errors:Object[], pdf:Object}>}
     */
    generateDocuments: function (sTenderId, aCandidates, oWant) {
      var aClean = aCandidates.map(function (c) {
        var o = Object.assign({}, c);
        delete o.uiState;   // נגזר, לא נדרש בשרת
        return o;
      });
      return fetch("/api/outputs/" + encodeURIComponent(sTenderId) + "/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ want: oWant, candidates: aClean })
      }).then(function (oRes) {
        if (!oRes.ok) { throw new Error("generate failed: HTTP " + oRes.status); }
        return oRes.json();
      });
    },

    /**
     * מעדכן את המערכת הלוגיסטית (לפי מספר מכרז) שהרמ"ד סיים - חיווי "סיים עבודה" ותאריך שינוי.
     * TODO: לאשר מול אליצור האם זו קריאת פונקציה/שירות, ומה בדיוק מתעדכן.
     * @param {string} sTenderId
     */
    updateLogistics: function (sTenderId) {
      return stub("updateLogistics", { tenderId: sTenderId });
    },

    /**
     * מפיק קובץ אקסל מועמדים (שם, ת"ז, חברה, ציונים, ציון סופי, עדיפות).
     * TODO: האם ההפקה בצד הלקוח, ב-ABAP או באחריות אליצור? מבנה העמודות - יימסר מיואל.
     * @param {Object[]} aCandidates
     */
    buildCandidatesExcel: function (aCandidates) {
      return stub("buildCandidatesExcel", { count: aCandidates.length });
    },

    /**
     * אורז מסמכים רלוונטיים (קו"ח, השכלה, נלווים) ל-ZIP.
     * TODO: אילו מסמכים נכללים (כל המועמדים או רק בעדיפות)? ההרכבה - לאשר מול אליצור.
     * @param {Object[]} aCandidates
     */
    buildDocumentsZip: function (aCandidates) {
      return stub("buildDocumentsZip", { count: aCandidates.length });
    },

    /**
     * מפיק מכתבי המלצה למועמדים בעדיפות 1-3 מתוך שדות ההמלצה (השתלה בתבנית וורד).
     * TODO (יואל): תבנית הוורד ושמות השדות הנשתלים טרם התקבלו.
     * @param {Object[]} aHighPriorityCandidates
     */
    buildRecommendationLetters: function (aHighPriorityCandidates) {
      return stub("buildRecommendationLetters", { count: aHighPriorityCandidates.length });
    },

    /**
     * שולח את התוצרים לרשימת התפוצה / מפעיל פונקציה מול אליצור.
     * כלל בטיחות: שליחה בפועל דורשת אישור מפורש של המשתמש - כאן רק stub.
     * TODO: רשימת תפוצה, ערוץ שליחה (מייל/שירות) ואחריות - לאשר מול אליצור.
     * @param {string} sTenderId
     * @param {Object} oArtifacts תוצרי השלבים הקודמים
     */
    sendToDistribution: function (sTenderId, oArtifacts) {
      return stub("sendToDistribution", { tenderId: sTenderId, artifacts: oArtifacts });
    },

    /**
     * רצף "סיים" המלא. מופעל רק אחרי שהוולידציה עברה ואחרי אישור המשתמש.
     * סדר: עדכון לוגיסטיקה -> אקסל -> ZIP -> מכתבים -> שליחה.
     * נכשל שלב = נעצר הרצף והשגיאה מועברת ל-Controller.
     *
     * @param {string} sTenderId
     * @param {Object[]} aCandidates כל מועמדי המכרז
     * @returns {Promise}
     */
    finishTender: function (sTenderId, aCandidates) {
      var that = this;
      // עדיפות גבוהה לפי config.HIGH_PRIORITY_MAX (ולא מספר קשיח)
      var aHigh = aCandidates.filter(function (c) { return InterviewLogic.isHighPriority(c.priority); });
      var oArtifacts = {};
      // TODO: כישלון בשלב מאוחר משאיר את הלוגיסטיקה מסומנת "סיים" בלי תוצרים. נדרשת החלטה (פיצוי/ניסיון חוזר/סדר שונה).
      // TODO: האם עדכון הלוגיסטיקה צריך להיות ראשון או אחרון (כדי לא לסמן "סיים" אם ההפקה נכשלה)? לאשר.
      return that.updateLogistics(sTenderId)
        .then(function () { return that.buildCandidatesExcel(aCandidates); })
        .then(function (r) { oArtifacts.excel = r; return that.buildDocumentsZip(aCandidates); })
        .then(function (r) { oArtifacts.zip = r; return that.buildRecommendationLetters(aHigh); })
        .then(function (r) { oArtifacts.letters = r; return that.sendToDistribution(sTenderId, oArtifacts); });
    },

    /**
     * "בטל מכרז": יציאה נקייה - ללא שמירה, ללא ולידציה.
     * TODO: לוודא מול המערכת הלוגיסטית האם נדרש גם עדכון סטטוס/אינדיקציה
     *       (כרגע אין שום קריאה לשרת - רק סגירת המסך).
     * @param {string} sTenderId
     */
    cancelTender: function (sTenderId) {
      return stub("cancelTender (clean exit only)", { tenderId: sTenderId });
    }
  };
});
