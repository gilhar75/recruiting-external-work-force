/**
 * @fileoverview לוגיקה עסקית טהורה של המסך (ללא תלות ב-UI):
 * חישוב ציון, כללי תעדוף, בניית שדות המלצה, וולידציית "סיים", התקדמות וסיכום לפי חברה.
 * הפרדה זו מאפשרת בדיקות יחידה ושימוש חוזר בין מסכים.
 *
 * מבנה מועמד (תקציר): { idNumber, companyId, fullName, priority, conflictAck,
 *                      background:{formerPolice, otherCompanies[]},
 *                      interview:{summary, scores, finalScore},
 *                      recommendation:{interviewFields[], documentFields[]} }
 *
 * זהות שורה: אותה ת"ז יכולה להופיע בשתי חברות באותו מכרז, ולכן המפתח הייחודי של שורה
 * הוא companyId + idNumber (ראה candidateKey) ולא ת"ז בלבד.
 */
sap.ui.define([
  "pol/tech/tender/model/config"
], function (config) {
  "use strict";

  /** מפתחות הודעות שהן "בין מועמדים" - אינן נחשבות חוסר השלמה של המועמד עצמו. */
  var CROSS_RULE_KEYS = ["valDuplicatePriority", "valDuplicateCandidate", "valDuplicateInterview"];

  /** האם ערך ציון מולא. 0 (או ריק) = לא הוזן; הציון התקף הוא 1-10. */
  function isScoreFilled(vScore) {
    return vScore !== null && vScore !== undefined && String(vScore).trim() !== "" && Number(vScore) !== 0;
  }

  /** האם הציון מספר חוקי בטווח SCORE_MIN..SCORE_MAX (הגנה גם על טיוטה/נתונים שנטענו מבחוץ). */
  function isScoreValid(vScore) {
    if (!isScoreFilled(vScore)) { return false; }
    var n = Number(vScore);
    return !isNaN(n) && n >= config.SCORE_MIN && n <= config.SCORE_MAX;
  }

  /**
   * האם הוזן משהו בשורת מועמד (ציון, סיכום, עדיפות או סיבת אי-ראיון).
   * משמש לכלל "אותה ת"ז בכמה הצעות": ראיון מוזן תחת הצעה אחת בלבד.
   */
  function hasInterviewData(c) {
    var oIv = c.interview || {};
    return !!c.priority || !!c.notInterviewedReason || isTextFilled(oIv.summary) ||
      config.INTERVIEW_PARAMS.some(function (p) { return String((oIv.scores || {})[p.key] || "0") !== "0"; });
  }

  /** האם מחרוזת טקסט מולאה (לא ריקה ולא רווחים בלבד). */
  function isTextFilled(sText) {
    return typeof sText === "string" && sText.trim() !== "";
  }

  /**
   * ממזג שדות קיימים עם התבנית: שומר ערכים קיימים, מוסיף שדות חסרים.
   * @private
   */
  function mergeFields(aExisting, aTemplate) {
    var aOut = (aExisting || []).slice();
    aTemplate.forEach(function (t) {
      var oFound = aOut.filter(function (f) { return f.key === t.key; })[0];
      if (!oFound) {
        aOut.push({ key: t.key, label: t.label, value: "", required: !!t.required, multiline: t.multiline !== false,
          options: t.options || null });
      } else {
        // תווית/חובה נלקחות מהתבנית כך ששינוי קונפיגורציה משפיע גם על נתונים קיימים.
        oFound.label = t.label;
        oFound.required = !!t.required;
        oFound.multiline = t.multiline !== false;
        oFound.options = t.options || null;
        // שדה עם רשימת קודים: ערך שנשמר בעבר כתיאור (למשל "אישי") מומר לקוד
        if (t.options && oFound.value && !t.options.some(function (o) { return o.key === oFound.value; })) {
          var oOpt = t.options.filter(function (o) { return o.text === oFound.value; })[0];
          oFound.value = oOpt ? oOpt.key : "";
        }
      }
    });
    return aOut;
  }

  var InterviewLogic = {

    /**
     * מפתח ייחודי של שורת מועמד במכרז (חברה + ת"ז).
     * @param {Object} oCandidate
     * @returns {string}
     */
    candidateKey: function (oCandidate) {
      return (oCandidate.companyId || "") + "|" + oCandidate.idNumber;
    },

    /**
     * מחשב ציון סופי = ממוצע רגיל של כל פרמטרי הראיון.
     * תנאי: כל הפרמטרים מוזנים. אם חסר אפילו אחד - מחזיר null (אין ציון חלקי).
     * הערה: 0 = לא הוזן, ולכן ציון חסר מונע חישוב ציון סופי.
     *
     * @param {Object} oScores אובייקט ציונים, למשל {professional:"9", personal:"8", experience:"9", impression:"9"}
     * @returns {number|null} הממוצע מעוגל ל-FINAL_SCORE_DECIMALS ספרות, או null.
     */
    calculateFinalScore: function (oScores) {
      var aKeys = config.INTERVIEW_PARAMS.map(function (p) { return p.key; });
      var fSum = 0;
      for (var i = 0; i < aKeys.length; i++) {
        var vScore = oScores ? oScores[aKeys[i]] : null;
        if (!isScoreValid(vScore)) {
          return null;
        }
        fSum += Number(vScore);
      }
      var fFactor = Math.pow(10, config.FINAL_SCORE_DECIMALS);
      return Math.round((fSum / aKeys.length) * fFactor) / fFactor;
    },

    /**
     * האם העדיפות היא "גבוהה" (1..HIGH_PRIORITY_MAX).
     * @param {string|number} vPriority ערך העדיפות ("" = ללא תעדוף).
     * @returns {boolean}
     */
    isHighPriority: function (vPriority) {
      var n = Number(vPriority);
      return vPriority !== "" && vPriority !== null && vPriority !== undefined &&
        n >= 1 && n <= config.HIGH_PRIORITY_MAX;
    },

    /**
     * מבטיח שלמועמד יש את כל שדות ההמלצה לפי התבנית ב-config (ללא מחיקת ערכים קיימים).
     * נקרא בעת בחירת עדיפות 1-3 וגם בטעינת הנתונים.
     * שדות שהוסרו מהתבנית אינם נמחקים אוטומטית (למניעת אובדן טקסט).
     *
     * @param {Object} oCandidate אובייקט המועמד (מעודכן במקום).
     */
    ensureRecommendationFields: function (oCandidate) {
      oCandidate.recommendation = oCandidate.recommendation || {};
      oCandidate.recommendation.interviewFields = mergeFields(
        oCandidate.recommendation.interviewFields, config.RECOMMENDATION_INTERVIEW_FIELDS);
      oCandidate.recommendation.documentFields = mergeFields(
        oCandidate.recommendation.documentFields, config.RECOMMENDATION_DOCUMENT_FIELDS);
    },

    /**
     * מחזיר מועמד אחר (שורה אחרת) שמחזיק כבר באותה עדיפות גבוהה. לשימוש בהגנה מפני כפילות עדיפות.
     * @param {Object[]} aCandidates כל המועמדים.
     * @param {Object} oCandidate המועמד שמקבל את העדיפות.
     * @returns {Object|undefined} המועמד המחזיק בעדיפות, או undefined אם אין התנגשות / הכלל כבוי.
     */
    findPriorityHolder: function (aCandidates, oCandidate) {
      if (!config.UNIQUE_HIGH_PRIORITY || !InterviewLogic.isHighPriority(oCandidate.priority)) {
        return undefined;
      }
      return aCandidates.filter(function (c) {
        return c !== oCandidate && String(c.priority) === String(oCandidate.priority);
      })[0];
    },

    /**
     * בונה את הודעות החוסר של מועמד בודד.
     *
     * כללים:
     *  1. כל הפרמטרים מוזנים (0-10) + סיכום ראיון לא ריק.
     *  2. עדיפות 1-3: כל שדות ההמלצה שסומנו required מלאים.
     *  3. עדיפות 1-3 + עובד משטרה בעבר: נדרש אישור ניגוד עניינים (config.FORMER_POLICE_REQUIRES_ACK).
     *  4. (בין מועמדים, רק אם oCross נמסר) עדיפות ייחודית; אותה ת"ז לא מתועדפת בשתי חברות.
     *
     * @param {Object} c המועמד.
     * @param {Object} [oCross] {highCountByPriority:{}, highCountById:{}} - נתוני סיכום בין מועמדים.
     * @returns {Array<{key:string, args:Array}>}
     */
    getCandidateMessages: function (c, oCross) {
      var aMsg = [];
      var oIv = c.interview || {};
      var bHigh = InterviewLogic.isHighPriority(c.priority);

      // אותה ת"ז בכמה הצעות (תרחיש חריג): ראיון מוזן תחת הצעה אחת בלבד. שורה ריקה כשהוזן ראיון בשורה אחרת פטורה.
      var bDupInterview = false;
      if (oCross && oCross.dupSize && oCross.dupSize[c.idNumber] > 1) {
        var bData = hasInterviewData(c);
        if (!bData && oCross.dupFilled[c.idNumber] >= 1) { return []; }
        bDupInterview = bData && oCross.dupFilled[c.idNumber] > 1;
      }

      // מועמד שלא רואיין (נבחרה סיבה): פטור מציונים וסיכום, ואינו יכול לקבל עדיפות.
      if (c.notInterviewedReason) {
        if (bHigh) { aMsg.push({ key: "valNotInterviewedPriority", args: [] }); }
        if (bDupInterview) { aMsg.push({ key: "valDuplicateInterview", args: [] }); }
        return aMsg;
      }

      // כלל 1: ציונים וסיכום
      var bMissingScore = config.INTERVIEW_PARAMS.some(function (p) {
        return !isScoreValid((oIv.scores || {})[p.key]);
      });
      if (bMissingScore) { aMsg.push({ key: "valMissingScores", args: [] }); }
      if (!isTextFilled(oIv.summary)) { aMsg.push({ key: "valMissingSummary", args: [] }); }

      if (bHigh) {
        // כלל 2: שדות המלצה
        var oRec = c.recommendation || {};
        [
          { list: oRec.interviewFields, tpl: config.RECOMMENDATION_INTERVIEW_FIELDS },
          { list: oRec.documentFields, tpl: config.RECOMMENDATION_DOCUMENT_FIELDS }
        ].forEach(function (g) {
          g.tpl.filter(function (t) { return t.required; }).forEach(function (t) {
            var oField = (g.list || []).filter(function (f) { return f.key === t.key; })[0];
            if (!oField || !isTextFilled(oField.value)) {
              aMsg.push({ key: "valMissingRecField", args: [t.label] });
            }
          });
        });

        // כלל 3: עובד משטרה בעבר
        if (config.FORMER_POLICE_REQUIRES_ACK && c.background && c.background.formerPolice && !c.conflictAck) {
          aMsg.push({ key: "valFormerPoliceAck", args: [] });
        }

        // כלל 4: בין מועמדים
        if (oCross) {
          if (config.UNIQUE_HIGH_PRIORITY && oCross.highCountByPriority[c.priority] > 1) {
            aMsg.push({ key: "valDuplicatePriority", args: [c.priority] });
          }
          if (!config.ALLOW_SAME_CANDIDATE_HIGH_PRIORITY_TWICE && oCross.highCountById[c.idNumber] > 1) {
            aMsg.push({ key: "valDuplicateCandidate", args: [] });
          }
        }
      }
      if (bDupInterview) { aMsg.push({ key: "valDuplicateInterview", args: [] }); }
      return aMsg;
    },

    /**
     * ניתוח מלא של כל המועמדים: הודעות, האם הושלם, והתקדמות.
     * "הושלם" = המועמד עצמו עומד בכללים 1-3 (כללי "בין מועמדים" אינם נספרים כאן).
     *
     * @param {Object[]} aCandidates
     * @returns {{byKey:Object, errors:Array, done:number, total:number}}
     *   byKey[candidateKey] = {messages, complete}; errors בפורמט validateFinish.
     */
    analyze: function (aCandidates) {
      var oCross = { highCountByPriority: {}, highCountById: {}, dupSize: {}, dupFilled: {} };
      aCandidates.forEach(function (c) {
        oCross.dupSize[c.idNumber] = (oCross.dupSize[c.idNumber] || 0) + 1;
        if (hasInterviewData(c)) { oCross.dupFilled[c.idNumber] = (oCross.dupFilled[c.idNumber] || 0) + 1; }
        if (InterviewLogic.isHighPriority(c.priority)) {
          oCross.highCountByPriority[c.priority] = (oCross.highCountByPriority[c.priority] || 0) + 1;
          oCross.highCountById[c.idNumber] = (oCross.highCountById[c.idNumber] || 0) + 1;
        }
      });

      var oResult = { byKey: {}, errors: [], done: 0, total: aCandidates.length };
      aCandidates.forEach(function (c) {
        var aMsg = InterviewLogic.getCandidateMessages(c, oCross);
        var bComplete = aMsg.every(function (m) { return CROSS_RULE_KEYS.indexOf(m.key) !== -1; });
        var sKey = InterviewLogic.candidateKey(c);
        // נעילה: אותה ת"ז בכמה הצעות, ובשורה זו ריקה כשבשורה אחרת כבר הוזן ראיון
        var bDupLocked = oCross.dupSize[c.idNumber] > 1 && !hasInterviewData(c) && (oCross.dupFilled[c.idNumber] || 0) >= 1;
        oResult.byKey[sKey] = { messages: aMsg, complete: bComplete, dupLocked: bDupLocked };
        if (bComplete) { oResult.done++; }
        if (aMsg.length) {
          oResult.errors.push({ key: sKey, idNumber: c.idNumber, fullName: c.fullName, messages: aMsg });
        }
      });
      return oResult;
    },

    /**
     * ולידציית כפתור "סיים". בודקת את כל המועמדים ומחזירה רשימת שגיאות לפי מועמד (שורה).
     * תעדוף עצמו אינו חובה: מועמד ללא עדיפות מחויב רק בכלל 1.
     *
     * @param {Object[]} aCandidates רשימת המועמדים של המכרז.
     * @returns {Array<{key:string, idNumber:string, fullName:string, messages:Array<{key:string, args:Array}>}>}
     *          רשימה ריקה = הוולידציה עברה.
     */
    validateFinish: function (aCandidates) {
      return InterviewLogic.analyze(aCandidates).errors;
    },

    /**
     * סיכום לכל חברה: כמות מועמדים, כמה הושלמו, כמה בעדיפות 1-3, ממוצע ציון סופי,
     * (נתוני מחיר אינם חלק מהתהליך הזה ולכן אינם מוצגים.)
     *
     * @param {Object[]} aCompanies [{companyId, name, bidFile}] מהמכרז.
     * @param {Object[]} aCandidates
     * @param {Object} oByKey תוצאת analyze().byKey
     * @returns {Object[]} aCompanies מועשר.
     */
    summarizeCompanies: function (aCompanies, aCandidates, oByKey) {
      return aCompanies.map(function (co) {
        var aMine = aCandidates.filter(function (c) { return c.companyId === co.companyId; });
        var aScores = aMine.map(function (c) { return c.interview && c.interview.finalScore; })
          .filter(function (n) { return typeof n === "number"; });
        var fAvg = aScores.length
          ? Math.round(aScores.reduce(function (a, b) { return a + b; }, 0) / aScores.length * 100) / 100
          : null;
        return {
          companyId: co.companyId,
          name: co.name,
          bidFile: co.bidFile,
          candidateCount: aMine.length,
          doneCount: aMine.filter(function (c) {
            var o = oByKey[InterviewLogic.candidateKey(c)]; return o && o.complete;
          }).length,
          highCount: aMine.filter(function (c) { return InterviewLogic.isHighPriority(c.priority); }).length,
          avgFinalScore: fAvg
        };
      });
    }
  };

  return InterviewLogic;
});
