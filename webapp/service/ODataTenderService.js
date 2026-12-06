/**
 * @fileoverview מתאם בין שירות ה-OData (MBT/ER_TENDER_SRV, V2) לבין מבנה הנתונים הגולמי שהמסך עובד איתו
 * (אותו מבנה כמו model/mockData.json: tenders[] -> companies[] -> candidates[] -> files[]).
 * TenderDataService ושאר המסך אינם משתנים: הם ממשיכים לקבל "oRaw" במבנה הקיים.
 *
 * מיפוי ישויות (ראה גם docs/odata-mapping.md):
 *   TenderHeader    (TenderNumber, Name)                       -> tender.tenderId, tender.title
 *   TenderCompany   (TenderNumber, BidNumber, CompanyName)     -> company.companyId (= BidNumber), company.name
 *   TenderCandidate (TenderNumber, BidNumber, CandId, CandName)-> candidate.idNumber, candidate.fullName
 *   TenderCandFile  (DocumentName, DocumentType, Dokar..Doktl) -> candidate.files[]
 *   CandidateFileStreamData (מדיה)                             -> streamUrl לפתיחת קובץ
 *
 * שדות שהמסך צריך ואין להם מקור ב-OData מקבלים ערך ברירת מחדל ומופיעים ברשימת "לא משויך" (docs/odata-mapping.md).
 * השירות כרגע לקריאה בלבד (כל ה-EntitySets: creatable/updatable/deletable = false), ולכן אין דרך לשמור הזנות.
 *
 * ContentBase64 (תוכן הקובץ בתוך הישות) אינו נקרא: הוא כבד, והפתיחה נעשית דרך זרם המדיה.
 */
sap.ui.define([
  "pol/tech/tender/model/config"
], function (config) {
  "use strict";

  var FILE_FIELDS = "TenderNumber,BidNumber,CandId,DocumentName,DocumentType,Dokar,Doknr,Dokvr,Doktl";

  /** מקור הנתונים. ניתן להחלפה (בדיקות): fetcher(url) -> Promise<Object> (גוף JSON של OData V2). */
  var _fetcher = function (sUrl) {
    return fetch(sUrl, { headers: { Accept: "application/json" }, credentials: "include" }).then(function (r) {
      if (!r.ok) { throw new Error("OData " + r.status + " " + sUrl); }
      return r.json();
    });
  };

  function baseUrl() {
    var s = config.ODATA_SERVICE_URL;
    return s.charAt(s.length - 1) === "/" ? s : s + "/";
  }

  /** ערך מחרוזת במפתח OData: גרש מוכפל + קידוד URL. */
  function k(v) { return "'" + encodeURIComponent(String(v === undefined || v === null ? "" : v).replace(/'/g, "''")) + "'"; }

  function results(o) { return o && o.results ? o.results : (Array.isArray(o) ? o : []); }

  /** מפתח הישות CandidateFileStreamData / TenderCandFile. */
  function fileKeyPredicate(f) {
    return "TenderNumber=" + k(f.TenderNumber) + ",BidNumber=" + k(f.BidNumber) + ",CandId=" + k(f.CandId) +
      ",DocumentName=" + k(f.DocumentName) + ",DocumentType=" + k(f.DocumentType);
  }

  /**
   * קטגוריית הקובץ במסך (CV / EDUCATION / SUPPORTING / BID) לפי Dokar (סוג מסמך ב-DMS).
   * ב-OData אין שדה קטגוריה מפורש: DocumentType הוא קוד של 4 תווים (פורמט/סיומת, לא קטגוריה).
   * הטבלה config.FILE_CATEGORY_BY_DOKAR ריקה עד שיוגדרו ערכי Dokar. עד אז הכול "מסמך נלווה".
   */
  function categoryOf(f) {
    return (config.FILE_CATEGORY_BY_DOKAR || {})[String(f.Dokar || "").trim()] || "SUPPORTING";
  }

  function mapFile(f) {
    return {
      fileId: [f.TenderNumber, f.BidNumber, f.CandId, f.DocumentName, f.DocumentType].join("|"),
      fileName: f.DocumentName,
      type: categoryOf(f),
      dmsDocId: (f.Doknr || "").trim(),
      dms: { dokar: f.Dokar, doknr: f.Doknr, dokvr: f.Dokvr, doktl: f.Doktl, documentType: f.DocumentType },
      streamUrl: baseUrl() + "CandidateFileStreamDataSet(" + fileKeyPredicate(f) + ")/$value"
    };
  }

  function mapCandidate(c, aFiles) {
    return {
      idNumber: c.CandId,
      fullName: c.CandName,
      thresholds: { education: null, experience: null }, // לא קיים ב-OData
      files: aFiles.map(mapFile),
      interview: { summary: "", scores: {}, finalScore: null }, // הזנות המשתמש: אין ישות ב-OData
      priority: "",
      recommendation: {}
    };
  }

  /** מכרז במבנה הגולמי, עם ברירות מחדל לשדות שאין להם מקור ב-OData. */
  function tenderSkeleton(oHeader, aCompanies) {
    return {
      tenderId: oHeader.TenderNumber,
      title: oHeader.Name,
      status: "", // אין סטטוס ב-OData: ריק = לא הושלם
      positionDetails: {}, // אין פרטי משרה ב-OData
      marom: {},
      existingSystem: { packageReceivedFromMarom: null, packageReceivedDate: null, ramadFinished: false, lastChangeDate: null }, // null = לא זמין
      summaryFile: null, // אין קובץ סיכום ברמת מכרז ב-OData
      companies: aCompanies
    };
  }

  var Svc = {

    /** החלפת מקור הנתונים (בדיקות). @param {function(string):Promise<Object>} fn */
    setFetcher: function (fn) { _fetcher = fn; },

    /**
     * ממפה תשובות OData למבנה הגולמי של המסך. פונקציה טהורה (ללא רשת).
     * @param {Object} oHeader ישות TenderHeader עם HeaderToCompanyNav/CompanyToCandidatesNav מורחבים.
     * @param {Object<string,Object[]>} mFiles קבצים לפי מפתח "BidNumber|CandId".
     * @returns {Object} כמו mockData: {tenders:[...], personBackground:{}}
     */
    mapToRaw: function (oHeader, mFiles) {
      var aCompanies = results(oHeader.HeaderToCompanyNav).map(function (co) {
        return {
          companyId: co.BidNumber,
          name: co.CompanyName,
          bid: { file: null }, // לא קיים ב-OData: קבצים קיימים רק ברמת מועמד
          candidates: results(co.CompanyToCandidatesNav).map(function (c) {
            return mapCandidate(c, (mFiles || {})[c.BidNumber + "|" + c.CandId] || []);
          })
        };
      });
      return {
        tenders: [tenderSkeleton(oHeader, aCompanies)],
        personBackground: {} // אין עבר במשטרה / היסטוריה ב-OData
      };
    },

    /**
     * חיפוש מועמדים לפי שם (מכיל, ללא התחשבות באותיות לועזיות): TenderCandidateSet עם substringof על CandName.
     * @param {string} sName
     * @returns {Promise<Array<{idNumber:string, fullName:string}>>}
     */
    searchByName: function (sName) {
      var sFilter = "substringof('" + String(sName).replace(/'/g, "''") + "',CandName)";
      var sUrl = baseUrl() + "TenderCandidateSet?$filter=" + encodeURIComponent(sFilter) + "&$select=CandId,CandName&$format=json";
      return _fetcher(sUrl).then(function (oRes) {
        return results(oRes.d || oRes).map(function (r) { return { idNumber: r.CandId, fullName: r.CandName }; });
      });
    },

    /**
     * כל ההגשות של ת"ז אחת (מסך 1): שאילתה על TenderCandidateSet לפי CandId, ואז כותרת וחברות של כל מכרז שנמצא,
     * וקבצי כל הגשה. כל מכרז כולל רק את החברה והמועמד הרלוונטיים.
     * @param {string} sCandId
     * @returns {Promise<Object>} מבנה גולמי; tenders ריק אם אין הגשות.
     */
    loadRawByCandidate: function (sCandId) {
      var sUrl = baseUrl() + "TenderCandidateSet?$filter=" + encodeURIComponent("CandId eq " + "'" + String(sCandId).replace(/'/g, "''") + "'") + "&$format=json";
      return _fetcher(sUrl).then(function (oRes) {
        var aRows = results(oRes.d || oRes);
        var aTenderIds = [];
        aRows.forEach(function (r) { if (aTenderIds.indexOf(r.TenderNumber) < 0) { aTenderIds.push(r.TenderNumber); } });
        return Promise.all(aTenderIds.map(function (t) {
          return _fetcher(baseUrl() + "TenderHeaderSet(" + k(t) + ")?$expand=HeaderToCompanyNav&$format=json")
            .then(function (o) { return o.d || o; });
        })).then(function (aHeaders) {
          return Promise.all(aRows.map(function (c) {
            var sFilesUrl = baseUrl() + "TenderCandidateSet(TenderNumber=" + k(c.TenderNumber) + ",BidNumber=" + k(c.BidNumber) +
              ",CandId=" + k(c.CandId) + ")/CandidateToFilesNav?$select=" + FILE_FIELDS + "&$format=json";
            return _fetcher(sFilesUrl).then(function (oF) { return results(oF.d || oF); }).catch(function () { return []; });
          })).then(function (aFiles) {
            var aTenders = aHeaders.map(function (h) {
              var aMine = aRows.map(function (c, i) { return { c: c, files: aFiles[i] }; })
                .filter(function (x) { return x.c.TenderNumber === h.TenderNumber; });
              var aCompanies = results(h.HeaderToCompanyNav).map(function (co) {
                return {
                  companyId: co.BidNumber, name: co.CompanyName, bid: { file: null },
                  candidates: aMine.filter(function (x) { return x.c.BidNumber === co.BidNumber; })
                    .map(function (x) { return mapCandidate(x.c, x.files); })
                };
              }).filter(function (co) { return co.candidates.length > 0; });
              return tenderSkeleton(h, aCompanies);
            });
            return { tenders: aTenders, personBackground: {} };
          });
        });
      });
    },

    /**
     * טוען מכרז מה-OData: כותרת + חברות + מועמדים בקריאה אחת (expand), וקבצי כל מועמד בקריאות נפרדות
     * (ללא ContentBase64).
     * @param {string} sTenderId מספר מכרז (TenderNumber).
     * @returns {Promise<Object>} מבנה גולמי כמו mockData, או {tenders:[]} אם המכרז לא נמצא.
     */
    loadRaw: function (sTenderId) {
      var sUrl = baseUrl() + "TenderHeaderSet(" + k(sTenderId) + ")?$expand=HeaderToCompanyNav/CompanyToCandidatesNav&$format=json";
      return _fetcher(sUrl).then(function (oRes) {
        var oHeader = oRes.d || oRes;
        var aCands = [];
        results(oHeader.HeaderToCompanyNav).forEach(function (co) {
          results(co.CompanyToCandidatesNav).forEach(function (c) { aCands.push(c); });
        });
        return Promise.all(aCands.map(function (c) {
          var sFilesUrl = baseUrl() + "TenderCandidateSet(TenderNumber=" + k(c.TenderNumber) + ",BidNumber=" + k(c.BidNumber) +
            ",CandId=" + k(c.CandId) + ")/CandidateToFilesNav?$select=" + FILE_FIELDS + "&$format=json";
          // כישלון בקבצי מועמד אחד אינו מפיל את המכרז: קבצים לא זמינים למועמד הזה בלבד
          return _fetcher(sFilesUrl).then(function (oF) { return results(oF.d || oF); }).catch(function () { return []; });
        })).then(function (aAll) {
          var mFiles = {};
          aCands.forEach(function (c, i) { mFiles[c.BidNumber + "|" + c.CandId] = aAll[i]; });
          return Svc.mapToRaw(oHeader, mFiles);
        });
      }).catch(function (e) {
        // מכרז שלא נמצא (404) = לא נמצא. שגיאה אחרת מועברת הלאה.
        if (/OData 404/.test(String(e && e.message))) { return { tenders: [], personBackground: {} }; }
        throw e;
      });
    }
  };

  return Svc;
});
