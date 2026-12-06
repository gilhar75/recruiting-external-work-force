/**
 * @fileoverview שירות נתונים (Mock) - מתרגם את מבנה ה-JSON הגולמי של TIPCO
 * (מכרז -> חברות -> מועמדים -> קבצים) למבנים שטוחים שמתאימים לטבלאות ה-UI.
 *
 * כל הגישה לנתונים עוברת כאן, כך שבחיבור ל-OData/Z/DMS יוחלף רק הקובץ הזה.
 * TODO: החלפה בקריאות OData (טבלת מכרז+ת"ז, טבלת DMS, היסטוריה). לאשר מול אליצור.
 */
sap.ui.define([
  "pol/tech/tender/model/config",
  "pol/tech/tender/util/InterviewLogic"
], function (config, InterviewLogic) {
  "use strict";

  /** עותק עמוק, כדי שעריכות המסך לא ישנו את המקור הגולמי. */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /** האם לראיון יש תוכן (כדי לא להציג "ראיון קודם" ריק). */
  function hasInterviewContent(oIv) {
    return !!oIv && ((oIv.summary && oIv.summary.trim() !== "") || oIv.finalScore !== null && oIv.finalScore !== undefined);
  }

  /** מחזיר את כל הופעות ת"ז במכרזים (חוץ מ-sExcludeTenderId אם נמסר). */
  function findAppearances(oRaw, sIdNumber, sExcludeTenderId) {
    var aOut = [];
    oRaw.tenders.forEach(function (t) {
      if (t.tenderId === sExcludeTenderId) { return; }
      t.companies.forEach(function (co) {
        co.candidates.forEach(function (c) {
          if (c.idNumber === sIdNumber) {
            aOut.push({ tender: t, company: co, candidate: c });
          }
        });
      });
    });
    return aOut;
  }

  /** מספר מכרזים ייחודיים ברשימת הופעות (אותה ת"ז בשתי חברות באותו מכרז נספרת פעם אחת). */
  function countDistinctTenders(aAppearances) {
    var m = {};
    aAppearances.forEach(function (a) { m[a.tender.tenderId] = true; });
    return Object.keys(m).length;
  }

  return {

    /**
     * האם המכרז נעול לעריכה (קריאה בלבד): סטטוס סגור/מבוטל או שהרמ"ד כבר סיים.
     * @param {Object} oTender אובייקט tender (כמו שמוחזר מ-getTenderViewData).
     * @returns {boolean}
     */
    isTenderLocked: function (oTender) {
      return config.LOCKED_TENDER_STATUSES.indexOf(oTender.status) !== -1 ||
        !!(oTender.existingSystem && oTender.existingSystem.ramadFinished);
    },

    /**
     * בונה את נתוני מסך המכרז: כותרת + רשימת מועמדים שטוחה.
     * כל מועמד מועשר ב: שם חברה, קבצים (כולל הצעת מחיר של החברה), רקע (עובד משטרה/מכרזים קודמים),
     * ושדות המלצה לפי התבנית.
     *
     * @param {Object} oRaw תוכן מודל "tenders" (mockData).
     * @param {string} sTenderId מספר מכרז.
     * @returns {Object|null} {tender, candidates[]} או null אם המכרז לא נמצא.
     */
    getTenderViewData: function (oRaw, sTenderId) {
      var oTender = oRaw.tenders.filter(function (t) { return t.tenderId === sTenderId; })[0];
      if (!oTender) { return null; }

      var aCandidates = [];
      oTender.companies.forEach(function (co) {
        co.candidates.forEach(function (c) {
          var oCand = clone(c);
          oCand.companyId = co.companyId;
          oCand.companyName = co.name;

          // קבצי המועמד + הצעת המחיר של החברה (scope מבדיל בין רמת מועמד לרמת חברה).
          oCand.files = (oCand.files || []).map(function (f) { f.scope = "candidate"; return f; });
          if (co.bid && co.bid.file) {
            var oBidFile = clone(co.bid.file);
            oBidFile.scope = "company";
            oCand.files.push(oBidFile);
          }

          oCand.background = this.getBackground(oRaw, c.idNumber, sTenderId);
          // אותה ת"ז בחברה אחרת באותו מכרז (תהליך: מועמד שהוגש ע"י שתי חברות)
          oCand.background.otherCompanies = [];
          oTender.companies.forEach(function (other) {
            if (other.companyId !== co.companyId &&
              other.candidates.some(function (oc) { return oc.idNumber === c.idNumber; })) {
              oCand.background.otherCompanies.push(other.name);
            }
          });
          oCand.background.otherCompaniesText = oCand.background.otherCompanies.join(", ");
          oCand.priority = oCand.priority ? String(oCand.priority) : "";
          oCand.conflictAck = !!oCand.conflictAck;
          oCand.notInterviewedReason = oCand.notInterviewedReason || "";
          // נרמול: כל פרמטרי הראיון קיימים כמחרוזת (Select עובד עם מפתחות טקסטואליים)
          oCand.interview = oCand.interview || {};
          oCand.interview.summary = oCand.interview.summary || "";
          oCand.interview.scores = oCand.interview.scores || {};
          config.INTERVIEW_PARAMS.forEach(function (p) {
            var v = oCand.interview.scores[p.key];
            oCand.interview.scores[p.key] = v === undefined || v === null || String(v) === "" ? "0" : String(v); // 0 = לא הוזן
          });
          // הציון הסופי מחושב מחדש תמיד (לא סומכים על ערך מהמקור)
          oCand.interview.finalScore = InterviewLogic.calculateFinalScore(oCand.interview.scores);
          InterviewLogic.ensureRecommendationFields(oCand);
          oCand.rowKey = InterviewLogic.candidateKey(oCand);
          oCand.uiState = { hasError: false, errors: "", complete: false, isHigh: false, summaryMissing: false };
          oCand.seq = aCandidates.length; // סדר המקור (מיון ברירת מחדל)
          aCandidates.push(oCand);
        }, this);
      }, this);

      return {
        tender: {
          tenderId: oTender.tenderId,
          title: oTender.title,
          status: oTender.status,
          existingSystem: clone(oTender.existingSystem),
          summaryFile: oTender.summaryFile ? clone(oTender.summaryFile) : null
        },
        companies: oTender.companies.map(function (co) {
          return {
            companyId: co.companyId,
            name: co.name,
            bidFile: co.bid && co.bid.file ? clone(co.bid.file) : null
          };
        }),
        candidates: aCandidates
      };
    },

    /**
     * מידע רקע על מועמד: עובד משטרה בעבר, מכרזים קודמים, ראיונות קודמים.
     * "מכרזים קודמים" = הופעות בכל מכרז אחר מהמכרז הנוכחי.
     * TODO: מקור "עובד משטרה בעבר" והרשאות הצגה - להשלים (ראה mockData._doc.todo).
     *
     * @returns {{formerPolice:boolean, formerPoliceDetails:Object|null, formerPoliceText:string,
     *            previousTendersCount:number, previousInterviewsCount:number}}
     */
    getBackground: function (oRaw, sIdNumber, sCurrentTenderId) {
      var oPerson = (oRaw.personBackground || {})[sIdNumber] || {};
      var aPrev = findAppearances(oRaw, sIdNumber, sCurrentTenderId);
      return {
        formerPolice: !!oPerson.formerPolice,
        formerPoliceDetails: oPerson.formerPoliceDetails || null,
        // TODO: הרשאות הצגה - יחידה ושנות שירות הם מידע רגיש
        formerPoliceText: oPerson.formerPoliceDetails
          ? oPerson.formerPoliceDetails.unit + " (" + oPerson.formerPoliceDetails.fromYear + "-" + oPerson.formerPoliceDetails.toYear + ")"
          : "",
        previousTendersCount: countDistinctTenders(aPrev),
        previousInterviewsCount: aPrev.filter(function (a) { return hasInterviewContent(a.candidate.interview); }).length
      };
    },

    /**
     * ראיונות קודמים של אותה ת"ז (לחלון "ראיונות קודמים").
     * @returns {Object[]} [{tenderId, tenderTitle, companyName, date, interviewer, summary, finalScore}]
     */
    getPreviousInterviews: function (oRaw, sIdNumber, sCurrentTenderId) {
      return findAppearances(oRaw, sIdNumber, sCurrentTenderId)
        .filter(function (a) { return hasInterviewContent(a.candidate.interview); })
        .map(function (a) {
          var oIv = a.candidate.interview;
          return {
            tenderId: a.tender.tenderId,
            tenderTitle: a.tender.title,
            companyName: a.company.name,
            date: oIv.interviewDate || a.tender.existingSystem.lastChangeDate,
            interviewer: oIv.interviewer || "",
            summary: oIv.summary || "",
            finalScore: oIv.finalScore
          };
        });
    },

    /**
     * נתוני מסך 1 (מבט מועמד): רשומה אחת לכל ת"ז, עם כל הופעותיה בכל המכרזים.
     * כל רשומה כוללת: דגלי סינון (formerPolice, multiTender, everHigh), הופעות (appearances),
     * ראיונות קודמים עם תוכן (interviews) וקבצים מכל המכרזים (files, עם שיוך מכרז) לקרוסלה.
     * TODO: החלפה בשירות/טבלת היסטוריה לפי ת"ז, כולל הרשאות הצגה (formerPolice רגיש).
     * @returns {Object[]}
     */
    getCandidatesById: function (oRaw) {
      var mById = {};
      oRaw.tenders.forEach(function (t) {
        var bLocked = this.isTenderLocked(t);
        t.companies.forEach(function (co) {
          co.candidates.forEach(function (c) {
            var o = mById[c.idNumber] = mById[c.idNumber] || {
              idNumber: c.idNumber, fullName: c.fullName, appearances: [], files: []
            };
            var oIv = c.interview || {};
            o.appearances.push({
              tenderId: t.tenderId,
              tenderTitle: t.title,
              tenderStatus: t.status,
              locked: bLocked,
              date: t.existingSystem.lastChangeDate,
              companyName: co.name,
              finalScore: oIv.finalScore === undefined ? null : oIv.finalScore,
              priority: c.priority ? String(c.priority) : "",
              interviewer: oIv.interviewer || "",
              interviewDate: oIv.interviewDate || t.existingSystem.lastChangeDate,
              summary: oIv.summary || "",
              hasInterview: hasInterviewContent(oIv)
            });
            // קבצי המועמד + הצעת המחיר של החברה, עם שיוך למכרז (להצגה בקרוסלה)
            (c.files || []).concat(co.bid && co.bid.file ? [co.bid.file] : []).forEach(function (f) {
              var oF = clone(f);
              oF.tenderId = t.tenderId;
              oF.tenderTitle = t.title;
              oF.companyName = co.name;
              o.files.push(oF);
            });
          });
        });
      }, this);

      return Object.keys(mById).map(function (sId) {
        var o = mById[sId];
        var oPerson = (oRaw.personBackground || {})[sId] || {};
        o.appearances.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
        // מכרזים ייחודיים: אותה ת"ז בשתי חברות באותו מכרז נספרת פעם אחת
        o.tendersCount = Object.keys(o.appearances.reduce(function (m, a) { m[a.tenderId] = 1; return m; }, {})).length;
        o.multiTender = o.tendersCount > 1;
        o.lastTenderId = o.appearances[0].tenderId;
        o.lastTenderTitle = o.appearances[0].tenderTitle;
        o.lastFinalScore = o.appearances[0].finalScore;
        o.everHigh = o.appearances.some(function (a) { return InterviewLogic.isHighPriority(a.priority); });
        // ראיונות קודמים: רק ממכרזים שהסתיימו (לא טיוטה של מכרז פתוח, כולל הנוכחי)
        o.interviews = o.appearances.filter(function (a) { return a.hasInterview && a.locked; });
        o.formerPolice = !!oPerson.formerPolice;
        // TODO: הרשאות הצגה - יחידה ושנות שירות הם מידע רגיש
        o.formerPoliceText = oPerson.formerPoliceDetails
          ? oPerson.formerPoliceDetails.unit + " (" + oPerson.formerPoliceDetails.fromYear + "-" + oPerson.formerPoliceDetails.toYear + ")"
          : "";
        o.filesCount = o.files.length;
        return o;
      });
    }
  };
});
