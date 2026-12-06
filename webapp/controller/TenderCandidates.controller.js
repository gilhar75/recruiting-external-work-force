/**
 * @fileoverview Controller מסך 2: מועמדים לפי מכרז - מסך העבודה המרכזי של הרמ"ד.
 *
 * אחריות:
 *  - טעינת מכרז לפי מספר מה-URL (#/tender/<id>) לתוך מודל מקומי "view".
 *  - חישוב ציון סופי (ממוצע 4 פרמטרים), התקדמות וסיכום חברות בכל שינוי (_refreshDerived).
 *  - ניהול תעדוף 1-3 (כולל הגנה מפני כפילות) ופתיחת שדות המלצה.
 *  - סינון, מיון וחיפוש בטבלת המועמדים.
 *  - מצב קריאה בלבד (מכרז סגור / הרמ"ד כבר סיים).
 *  - שינויים שטרם נשלחו: אזהרה ביציאה + שמירת טיוטה מקומית (DraftStore) כתחליף ל"שמירה שוטפת".
 *  - פתיחת היסטוריית ראיונות וצפייה בקבצים.
 *  - "סיים" (ולידציה + רצף סיום) ו"בטל מכרז" (יציאה נקייה).
 *  - "הפק מסמכים" (פעולה משנית): הפקת טופס השמה ומכתבי המלצה להורדה. אינה שולחת דבר ואינה חלק מ"סיים".
 *
 * הלוגיקה העסקית (חישוב/ולידציה/סיכומים) נמצאת ב-util/InterviewLogic.js; כאן רק חיבור ל-UI.
 *
 * מודל "view" (תקציר): busy, readOnly, readOnlyText, showErrors, dirty, tender, companies[],
 *   candidates[] (כל מועמד כולל uiState נגזר), progress, draft, filter, visibleCount,
 *   scoreOptions[], priorityOptions[], companyFilterOptions[], statusOptions[], sortOptions[].
 */
sap.ui.define([
  "pol/tech/tender/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "sap/ui/model/Filter",
  "sap/ui/model/FilterOperator",
  "sap/ui/model/Sorter",
  "sap/ui/core/Fragment",
  "sap/m/MessageBox",
  "sap/m/MessageToast",
  "sap/ui/core/InvisibleMessage",
  "sap/base/security/encodeXML",
  "pol/tech/tender/model/config",
  "pol/tech/tender/util/InterviewLogic",
  "pol/tech/tender/util/Formatter",
  "pol/tech/tender/util/DraftStore",
  "pol/tech/tender/service/TenderDataService",
  "pol/tech/tender/service/FinishService",
  "pol/tech/tender/service/LockService",
  "pol/tech/tender/service/UserService"
], function (BaseController, JSONModel, Filter, FilterOperator, Sorter, Fragment, MessageBox, MessageToast, InvisibleMessage,
  encodeXML, config, InterviewLogic, Formatter, DraftStore, TenderDataService, FinishService, LockService, UserService) {
  "use strict";

  /** נתיבים במודל שהם הזנת משתמש (שינוי בהם = "שינוי שטרם נשלח" ומחשב מחדש נגזרים). */
  var USER_EDIT_PATH = /^\/candidates\/\d+\/(priority|conflictAck|notInterviewedReason|interview|recommendation)(\/|$)/;

  return BaseController.extend("pol.tech.tender.controller.TenderCandidates", {

    formatter: Formatter,

    /* ====================================================================== */
    /* אתחול וטעינה                                                           */
    /* ====================================================================== */

    /**
     * יוצר את המודל המקומי "view" ומתחבר לנתיב byTender.
     * scoreOptions/priorityOptions הם רשימות הבחירה (DropBox) ונגזרים מה-config.
     */
    onInit: function () {
      var oModel = new JSONModel({
        busy: false,
        readOnly: false,
        readOnlyText: "",
        showErrors: false,
        dirty: false,
        tender: {},
        companies: [],
        candidates: [],
        selectedPath: "",
        progress: { done: 0, total: 0, percent: 0, text: "" },
        draft: { restored: false, restoredText: "", savedText: "" },
        filter: { query: "", company: "", status: "ALL", sort: "DEFAULT" },
        visibleCount: 0,
        companyVisible: {},
        scoreOptions: this._buildScoreOptions(),
        priorityOptions: this._buildPriorityOptions(),
        notInterviewedOptions: this._buildNotInterviewedOptions(),
        companyFilterOptions: [],
        statusOptions: this._buildStatusOptions(),
        sortOptions: this._buildSortOptions()
      });
      // הזנות משתמש (כתיבה דרך binding) מפעילות חישוב נגזרים + טיוטה. setProperty ידני אינו מפעיל אירוע זה.
      oModel.attachPropertyChange(this._onModelPropertyChange, this);
      this.getView().setModel(oModel, "view");

      this.getRouter().getRoute("byTender").attachPatternMatched(this._onRouteMatched, this);
      // יציאה מהמסך (מעבר לנתיב אחר): שמירת טיוטה אחרונה והסרת שומר היציאה.
      this.getRouter().attachRouteMatched(function (oEvent) {
        if (oEvent.getParameter("name") !== "byTender") { this._leaveWithUnsaved(); this._deactivate(); }
      }, this);
    },

    /** ניקוי מאזינים גלובליים (beforeunload) ושמירת טיוטה אחרונה. */
    onExit: function () {
      this._deactivate();
    },

    /**
     * רשימת ציונים: "-" (המפתח "0" = לא הוזן) + 1..10. הערכים מחרוזות כי Select עובד עם מפתחות טקסטואליים;
     * ההמרה למספר נעשית ב-InterviewLogic.calculateFinalScore.
     * @private
     * @returns {Array<{key:string,text:string}>}
     */
    _buildScoreOptions: function () {
      var a = [{ key: "0", text: "-" }]; // 0 = לא הוזן
      for (var i = config.SCORE_MIN; i <= config.SCORE_MAX; i++) {
        a.push({ key: String(i), text: String(i) });
      }
      return a;
    },

    /**
     * רשימת תעדוף: "ללא תעדוף" (ריק) + 1..PRIORITY_LEVELS. תעדוף אינו חובה.
     * @private
     */
    _buildPriorityOptions: function () {
      var a = [{ key: "", text: this.getText("noPriority") }];
      for (var i = 1; i <= config.PRIORITY_LEVELS; i++) {
        a.push({ key: String(i), text: this.getText("priorityN", [i]) });
      }
      return a;
    },

    /** @private סיבת אי-ראיון: ריק (רואיין) + הערכים מ-config. */
    _buildNotInterviewedOptions: function () {
      return [{ key: "", text: this.getText("notInterviewedNone") }].concat(config.NOT_INTERVIEWED_REASONS);
    },

    /** @private אפשרויות סינון לפי סטטוס. */
    _buildStatusOptions: function () {
      return [
        { key: "ALL", text: this.getText("filterStatusAll") },
        { key: "INCOMPLETE", text: this.getText("filterStatusIncomplete") },
        { key: "COMPLETE", text: this.getText("filterStatusComplete") },
        { key: "PRIORITIZED", text: this.getText("filterStatusPrioritized") },
        { key: "FLAGGED", text: this.getText("filterStatusFlagged") },
        { key: "FORMER_POLICE", text: this.getText("filterStatusFormerPolice") },
        { key: "PREV_TENDER", text: this.getText("filterStatusPrevTender") }
      ];
    },

    /** @private אפשרויות מיון. */
    _buildSortOptions: function () {
      return [
        { key: "DEFAULT", text: this.getText("sortDefault") },
        { key: "SCORE", text: this.getText("sortScoreDesc") },
        { key: "PRIORITY", text: this.getText("sortPriority") },
        { key: "NAME", text: this.getText("sortName") },
        { key: "COMPANY", text: this.getText("sortCompany") }
      ];
    },

    /**
     * נקרא בכל כניסה למסך. טוען את המכרז מה-Mock; אם לא נמצא - הודעה וחזרה למסך 1.
     * קובע מצב קריאה בלבד, משחזר טיוטה מקומית (אם יש ואם המסך ניתן לעריכה) ומחשב נגזרים.
     * @param {sap.ui.base.Event} oEvent אירוע patternMatched (פרמטר tenderId).
     * @private
     */
    _onRouteMatched: function (oEvent) {
      var sTenderId = oEvent.getParameter("arguments").tenderId;
      var oCur = this.getModel("view").getProperty("/tender") || {};
      if (oCur.tenderId && oCur.tenderId !== sTenderId) { this._leaveWithUnsaved(); }
      this._deactivate();
      var iTok = this._iLoad = (this._iLoad || 0) + 1; // טוקן טעינה: תוצאה ישנה לא דורסת מסך חדש
      this.getModel("view").setProperty("/busy", true);
      this.getRawData(sTenderId).then(function (oRaw) {
        if (iTok !== this._iLoad) { return; }
        var oData = TenderDataService.getTenderViewData(oRaw, sTenderId);
        if (!oData) {
          this.getModel("view").setProperty("/busy", true); // חוסם פעולות על מסך ריק עד סגירת ההודעה
          // החזרה למסך 1 רק אחרי סגירת ההודעה (ניווט מיידי סוגר/מסתיר אותה)
          MessageBox.error(this.getText("tenderNotFound", [sTenderId]), {
            onClose: function () { this.getRouter().navTo("byId", {}, true); }.bind(this)
          });
          return;
        }
        // נעילת עריכה: נדרשת רק אם המכרז ניתן לעריכה לפי הסטטוס. אם אחר מחזיק בנעילה, המסך לקריאה בלבד.
        var pLock = (config.LOCK_ENABLED && !TenderDataService.isTenderLocked(oData.tender))
          ? UserService.getCurrentUser().then(function (oUser) {
            return LockService.getOpenMode(sTenderId, oUser.name);
          })
          : Promise.resolve({ mode: "EDIT" });
        return pLock.then(function (oMode) {
          // מצב הפתיחה והודעת התצוגה מגיעים מ-SAP (שירות OData); ה-UI מציג אותם כפי שהם.
          var bEdit = oMode.mode === "EDIT" && config.LOCK_ENABLED && !TenderDataService.isTenderLocked(oData.tender);
          if (iTok !== this._iLoad) { // נווטו הלאה בזמן הטעינה: משחררים נעילה שנתפסה
            if (bEdit) { LockService.release(sTenderId); }
            return;
          }
          this._oLockedBy = oMode.mode === "DISPLAY" ? oMode : null;
          this._sLockTenderId = bEdit ? sTenderId : null;
          this._loadData(oData);
          this._activate();
        }.bind(this));
      }.bind(this)).catch(function (oErr) {
        if (iTok !== this._iLoad) { return; }
        // eslint-disable-next-line no-console
        console.error(oErr);
        this._showLoadError();
      }.bind(this));
    },

    /** @private כישלון טעינה: מסך נעול (בלי "סיים"/"שמירה") והודעה, ללא מסך ריק עם כפתורים פעילים. */
    _showLoadError: function () {
      var oModel = this.getModel("view");
      this._releaseLock();
      oModel.setProperty("/busy", false);
      oModel.setProperty("/readOnly", true);
      oModel.setProperty("/readOnlyText", this.getText("loadError"));
      MessageBox.error(this.getText("loadError"), {
        onClose: function () { this.getRouter().navTo("byId", {}, true); }.bind(this)
      });
    },

    /**
     * יציאה מהמסך (כפתור אחורה בדפדפן, שינוי כתובת, מעבר למכרז אחר) כשיש שינויים שלא נשמרו.
     * אי אפשר לעצור את הניווט, ולכן ההזנות נשמרות בזיכרון, ומוצעת חזרה לאותו מכרז עם ההזנות.
     * @private
     */
    _leaveWithUnsaved: function () {
      var oModel = this.getModel("view");
      if (!oModel || !oModel.getProperty("/dirty") || oModel.getProperty("/readOnly")) { return; }
      var sTenderId = oModel.getProperty("/tender/tenderId");
      this._oPending = { tenderId: sTenderId, draft: DraftStore.snapshot(oModel.getProperty("/candidates")) };
      oModel.setProperty("/dirty", false);
      var sBack = this.getText("btnBackToTender");
      MessageBox.warning(this.getText("leftUnsavedText"), {
        title: this.getText("leaveTitle"),
        actions: [sBack, this.getText("btnDiscardChanges")],
        emphasizedAction: sBack,
        onClose: function (sAction) {
          if (sAction === sBack) {
            this.getRouter().navTo("byTender", { tenderId: sTenderId });
          } else {
            this._oPending = null;
          }
        }.bind(this)
      });
    },

    /**
     * מציב נתוני מכרז במודל ומאפס מצב מסך (סינון, בחירה, שגיאות).
     * @param {{tender:Object, companies:Object[], candidates:Object[]}} oData פלט TenderDataService.
     * @private
     */
    _loadData: function (oData, bKeepFilter) {
      var oModel = this.getModel("view");
      var bStatusLocked = TenderDataService.isTenderLocked(oData.tender);
      var oLockedBy = this._oLockedBy || null; // מכרז בעריכה של רמ"ד אחר
      var bReadOnly = bStatusLocked || !!oLockedBy;
      var sTenderId = oData.tender.tenderId;

      // טיוטה מקומית: משוחזרת רק כשהמסך ניתן לעריכה. טיוטה ישנה של מכרז שננעל (סטטוס) נמחקת.
      // כשהמכרז נעול ע"י אחר הטיוטה נשמרת כמות שהיא ולא נטענת.
      var oDraft = null;
      var bPending = false;
      if (bStatusLocked) {
        DraftStore.clear(sTenderId);
      } else if (!oLockedBy) {
        oDraft = DraftStore.load(sTenderId);
        if (oDraft) { DraftStore.apply(oData.candidates, oDraft); }
        // הזנות שלא נשמרו ממסך שעזבו (חזרה דרך "חזור למכרז"): נטענות מעל הנתונים השמורים
        if (this._oPending && this._oPending.tenderId === sTenderId) {
          DraftStore.apply(oData.candidates, this._oPending.draft);
          bPending = true;
        }
      }
      this._oPending = null;

      oModel.setProperty("/tender", oData.tender);
      oModel.setProperty("/companies", oData.companies);
      oModel.setProperty("/candidates", oData.candidates);
      oModel.setProperty("/selectedPath", "");
      oModel.setProperty("/showErrors", false);
      oModel.setProperty("/busy", false);
      oModel.setProperty("/dirty", bPending); // נתונים שנשמרו בעבר אינם "שינוי שלא נשמר"
      oModel.setProperty("/odataMode", !!config.ODATA_ENABLED);
      oModel.setProperty("/outputsEnabled", !!config.OUTPUTS_ENABLED);
      oModel.setProperty("/readOnly", bReadOnly);
      oModel.setProperty("/readOnlyText", !bReadOnly ? ""
        : oLockedBy && !bStatusLocked
          ? oLockedBy.message
          : this._readOnlyText(oData.tender));
      oModel.setProperty("/draft", {
        restored: !!oDraft,
        restoredText: oDraft ? this.getText("draftRestored", [this._timeText(oDraft.savedAt)]) : "",
        savedText: ""
      });
      oModel.setProperty("/companyFilterOptions",
        [{ key: "", text: this.getText("filterAllCompanies") }].concat(
          oData.companies.map(function (co) { return { key: co.companyId, text: co.name }; })));

      if (bKeepFilter) {
        // רענון באותו מכרז: שומרים סינון/מיון קיימים; חברה שאינה קיימת עוד מתאפסת.
        var oF = oModel.getProperty("/filter");
        if (oF.company && !oData.companies.some(function (co) { return co.companyId === oF.company; })) {
          oModel.setProperty("/filter/company", "");
        }
        this._applyFilters();
      } else {
        this._resetFilters();
      }
      this._refreshDerived();
      this.byId("candidatesTable").removeSelections(true);
    },

    /** @private טקסט הסבר למצב קריאה בלבד. */
    _readOnlyText: function (oTender) {
      if (oTender.status === "C") { return this.getText("readOnlyCancelled"); }
      return this.getText(oTender.status === "D" ? "readOnlyDone" : "readOnlyFinished");
    },

    /** תג סטטוס המכרז בכותרת (formatter ב-View). ריק = בעבודה, D = הושלם, C = בוטל. */
    formatTenderStatus: function (sStatus, bRamadFinished) {
      if (sStatus === "C") { return this.getText("tenderStatusCancelled"); }
      return this.getText(sStatus === "D" || bRamadFinished ? "tenderStatusFinished" : "tenderStatusOpen");
    },

    /** תיאור סיבת אי-ראיון לפי הקוד (formatter ב-View). */
    formatNotInterviewed: function (sCode) {
      var o = config.NOT_INTERVIEWED_REASONS.filter(function (r) { return r.key === sCode; })[0];
      return o ? this.getText("notInterviewedChip", [o.text]) : "";
    },

    /** @private שעה בפורמט HH:MM מחותמת זמן. */
    _timeText: function (iMs) {
      var d = new Date(iMs);
      var pad = function (n) { return (n < 10 ? "0" : "") + n; };
      return pad(d.getHours()) + ":" + pad(d.getMinutes());
    },

    /**
     * כותרת הדף (משמשת כ-formatter ב-View).
     * @param {string} sTenderId
     * @returns {string}
     */
    formatTenderTitle: function (sTenderId) {
      return this.getText("tenderTitle", [sTenderId || ""]);
    },

    /**
     * "מוצגים X מתוך Y" (formatter ב-View).
     * @param {number} iVisible
     * @param {Array} aCandidates
     * @returns {string}
     */
    formatVisibleCount: function (iVisible, aCandidates) {
      return this.getText("visibleCount", [iVisible || 0, (aCandidates || []).length]);
    },

    /** @private טקסט צ'יפ "חברה: X" (formatter ב-View). */
    formatCompanyChip: function (sCompanyId, aCompanies) {
      var oCo = (aCompanies || []).filter(function (c) { return c.companyId === sCompanyId; })[0];
      return this.getText("activeFilterCompany", [oCo ? oCo.name : sCompanyId]);
    },

    /** @private מועמדים מוצגים בחברה (רק כשפחות מהכלל). */
    formatCompanyVisible: function (sCompanyId, mVisible, iCount) {
      var n = mVisible && mVisible[sCompanyId];
      return typeof n === "number" && n < iCount ? this.getText("companyVisibleOf", [n]) : "";
    },

    /** @private האם להציג את שורת "מוצגים X" בסיכום החברה. */
    formatCompanyVisibleShown: function (sCompanyId, mVisible, iCount) {
      return !!this.formatCompanyVisible(sCompanyId, mVisible, iCount);
    },

    /** @private תוויות חיווי רקע (formatters ב-View). */
    formatPrevBadge: function (n) { return this.getText("badgePrevTenders", [n || 0]); },
    formatPrevTooltip: function (n) { return this.getText("badgePrevTooltip", [n || 0]); },
    formatPoliceTooltip: function (sText) {
      return sText ? this.getText("badgePoliceTooltipDetails", [sText]) : this.getText("badgePoliceTooltip");
    },

    /** חיווי "עבד במשטרה": פותח את חלון המועמד בלשונית הרקע. */
    onBadgePolicePress: function (oEvent) {
      this._openCandidateDialog(oEvent.getSource().getBindingContext("view").getPath(), "background");
    },

    /** חיווי "מכרזים קודמים": פותח את היסטוריית הראיונות של המועמד. */
    onBadgeHistoryPress: function (oEvent) {
      this.getModel("view").setProperty("/selectedPath", oEvent.getSource().getBindingContext("view").getPath());
      this.onShowHistory();
    },

    /** @private טקסט "הוגש גם ע"י" (formatter ב-View). */
    formatOtherCompanies: function (sCompanies) {
      return sCompanies ? this.getText("otherCompanies", [sCompanies]) : "";
    },

    /** @private טקסט פרטי שירות במשטרה (formatter ב-View). */
    formatFormerPoliceDetails: function (sText) {
      return sText ? this.getText("formerPoliceDetails", [sText]) : "";
    },

    /* ====================================================================== */
    /* שינויים שטרם נשלחו, טיוטה ושומר יציאה                                  */
    /* ====================================================================== */

    /**
     * מפעיל שומר יציאה (beforeunload) לסגירת לשונית/רענון בזמן שיש שינויים שטרם נשלחו.
     * @private
     */
    _activate: function () {
      if (this._fnBeforeUnload) { return; }
      this._fnBeforeUnload = function (oEvt) {
        if (this.getModel("view").getProperty("/dirty")) {
          oEvt.preventDefault();
          oEvt.returnValue = ""; // נדרש בחלק מהדפדפנים להצגת הדיאלוג המובנה
        }
      }.bind(this);
      window.addEventListener("beforeunload", this._fnBeforeUnload);
      // סגירת לשונית: שחרור הנעילה (ניהול התפוגה באחריות SAP).
      this._fnPageHide = function () { this._releaseLock(); }.bind(this);
      window.addEventListener("pagehide", this._fnPageHide);
    },

    /** סוגר את חלון המועמד אם פתוח (אחרי סיום/ביטול המסך הופך לתצוגה בלבד). @private */
    _closeCandidateDialog: function () {
      if (this._pCandidateDialog) {
        this._pCandidateDialog.then(function (oDialog) { oDialog.close(); });
      }
    },

    /** משחרר את הנעילה שבידינו (אם יש). @private */
    _releaseLock: function () {
      if (this._sLockTenderId) {
        LockService.release(this._sLockTenderId);
        this._sLockTenderId = null;
      }
    },

    /** מסיר שומר יציאה ומשחרר נעילה (בעת יציאה מהמסך). @private */
    _deactivate: function () {
      if (this._fnBeforeUnload) {
        window.removeEventListener("beforeunload", this._fnBeforeUnload);
        this._fnBeforeUnload = null;
      }
      if (this._fnPageHide) {
        window.removeEventListener("pagehide", this._fnPageHide);
        this._fnPageHide = null;
      }
      this._releaseLock();
      if (this._pCandidateDialog) {
        this._pCandidateDialog.then(function (oDialog) { oDialog.close(); });
      }
    },

    /**
     * מאזין לכתיבה דרך binding (הזנת משתמש). מחשב מחדש ציון סופי (אם שונה ציון), נגזרים וטיוטה.
     * הנתיב נבנה מ-context + path יחסי.
     * @param {sap.ui.base.Event} oEvent אירוע propertyChange של JSONModel.
     * @private
     */
    _onModelPropertyChange: function (oEvent) {
      var oCtx = oEvent.getParameter("context");
      var sPath = oEvent.getParameter("path");
      var sFull = oCtx ? oCtx.getPath() + "/" + sPath : sPath;
      if (!USER_EDIT_PATH.test(sFull)) { return; }

      var oModel = this.getModel("view");
      // נבחרה סיבת אי-ראיון: מנקים את נתוני הראיון (ציונים, סיכום, עדיפות), כי המועמד לא רואיין.
      var mReason = /^(\/candidates\/\d+)\/notInterviewedReason$/.exec(sFull);
      if (mReason && !oModel.getProperty(sFull)) {
        // חזרה ל"רואיין": משחזרים את הנתונים שנוקו בבחירת הסיבה (אם נשמרו בזיכרון)
        var oBk = oModel.getProperty(mReason[1] + "/_backup");
        if (oBk) {
          config.INTERVIEW_PARAMS.forEach(function (p) {
            oModel.setProperty(mReason[1] + "/interview/scores/" + p.key, (oBk.scores || {})[p.key] || "0");
          });
          oModel.setProperty(mReason[1] + "/interview/summary", oBk.summary || "");
          oModel.setProperty(mReason[1] + "/priority", oBk.priority || "");
          oModel.setProperty(mReason[1] + "/interview/finalScore",
            InterviewLogic.calculateFinalScore(oModel.getProperty(mReason[1] + "/interview/scores")));
          oModel.setProperty(mReason[1] + "/_backup", null);
          this._afterEdit();
          return;
        }
      }
      if (mReason && oModel.getProperty(sFull)) {
        var sBase = mReason[1];
        var oIvNow = oModel.getProperty(sBase + "/interview") || {};
        var bHasData = !!oModel.getProperty(sBase + "/priority") || !!(oIvNow.summary && oIvNow.summary.trim()) ||
          config.INTERVIEW_PARAMS.some(function (p) { return String((oIvNow.scores || {})[p.key] || "0") !== "0"; });
        if (bHasData && !oModel.getProperty(sBase + "/_backup")) {
          oModel.setProperty(sBase + "/_backup", {
            scores: JSON.parse(JSON.stringify(oIvNow.scores || {})), summary: oIvNow.summary || "",
            priority: oModel.getProperty(sBase + "/priority") || ""
          });
        }
        config.INTERVIEW_PARAMS.forEach(function (p) { oModel.setProperty(sBase + "/interview/scores/" + p.key, "0"); });
        oModel.setProperty(sBase + "/interview/summary", "");
        oModel.setProperty(sBase + "/interview/finalScore", null);
        oModel.setProperty(sBase + "/priority", "");
        this._afterEdit();
        return;
      }
      var mScore = /^(\/candidates\/\d+)\/interview\/scores\//.exec(sFull);
      if (mScore) {
        oModel.setProperty(mScore[1] + "/interview/finalScore",
          InterviewLogic.calculateFinalScore(oModel.getProperty(mScore[1] + "/interview/scores")));
      }
      this._afterEdit();
    },

    /**
     * נקרא אחרי כל עריכה: מסמן "שינוי שטרם נשלח", מחשב נגזרים ומתזמן שמירת טיוטה.
     * @private
     */
    _afterEdit: function () {
      this.getModel("view").setProperty("/dirty", true);
      this._refreshDerived();
    },

    /**
     * שמירה משותפת: כפתור "שמירה", לפני "סיים" ולפני הפקת מסמכים.
     * כרגע הכתיבה היא תחליף פיתוח (DraftStore). בייצור: $batch על TenderCandidate ו-TenderCandRec.
     * @returns {boolean} האם השמירה הצליחה (false = לא להמשיך בפעולה שקראה לה).
     * @private
     */
    _saveNow: function () {
      var oModel = this.getModel("view");
      if (config.ODATA_ENABLED) {
        // במצב OData השמירה עדיין אינה מחוברת לשירות: לא מציגים "נשמר" כשלא נשמר דבר
        MessageBox.warning(this.getText("odataSaveUnavailable"));
        return false;
      }
      var iSaved = DraftStore.save(oModel.getProperty("/tender/tenderId"), oModel.getProperty("/candidates"));
      if (!iSaved) {
        MessageBox.error(this.getText("saveError"));
        return false;
      }
      oModel.setProperty("/dirty", false);
      oModel.setProperty("/draft/restored", false);
      oModel.setProperty("/draft/savedText", this.getText("savedAt", [this._timeText(iSaved)]));
      return true;
    },

    /**
     * שמירה יזומה (כפתור "שמירה"): שומר את כל ההזנות בטבלאות המכרז.
     * כרגע הכתיבה היא תחליף פיתוח (DraftStore, localStorage). בייצור: קריאת OData שכותבת ל-CAND ול-REC.
     * אין שמירה אוטומטית: הזנות שלא נשמרו אובדות ביציאה (המשתמש מקבל אזהרה).
     */
    onSave: function () {
      var oModel = this.getModel("view");
      if (oModel.getProperty("/readOnly") || oModel.getProperty("/busy")) { return; }
      if (this._saveNow()) { MessageToast.show(this.getText("saveSuccess")); }
    },

    /** "מחק טיוטה וטען מחדש" - מוחק את הטיוטה המקומית וטוען את הנתונים מהמקור. */
    onDiscardDraft: function () {
      var sTenderId = this.getModel("view").getProperty("/tender/tenderId");
      var sDiscard = this.getText("draftDiscard");
      MessageBox.confirm(this.getText("draftDiscardConfirm"), {
        title: this.getText("draftDiscard"),
        actions: [sDiscard, MessageBox.Action.CANCEL],
        emphasizedAction: MessageBox.Action.CANCEL,
        onClose: function (sAction) {
          if (sAction !== sDiscard) { return; }
          this.getRawData(sTenderId).then(function (oRaw) {
            var oData = TenderDataService.getTenderViewData(oRaw, sTenderId);
            if (!oData) { throw new Error("tender not found"); }
            DraftStore.clear(sTenderId); // נמחק רק אחרי שהטעינה הצליחה
            this._loadData(oData, true);
            MessageToast.show(this.getText("draftDiscarded"));
          }.bind(this)).catch(function (oErr) {
            // eslint-disable-next-line no-console
            console.error(oErr);
            MessageBox.error(this.getText("loadError"));
          }.bind(this));
        }.bind(this)
      });
    },

    /* ====================================================================== */
    /* נגזרים: התקדמות, סיכום חברות, מצב שורות                                */
    /* ====================================================================== */

    /**
     * מחשב מחדש את כל הנתונים הנגזרים מההזנות: מצב כל שורה (uiState), התקדמות וסיכום חברות.
     * שגיאות מוצגות בשורה ובתאים רק אחרי ניסיון "סיים" (showErrors) ומתעדכנות חי מאותו רגע.
     * עדכון רק של מה שהשתנה בפועל, כדי למנוע רינדור מיותר בזמן הקלדה.
     * @private
     */
    _refreshDerived: function () {
      var oModel = this.getModel("view");
      var aCandidates = oModel.getProperty("/candidates");
      var bShow = oModel.getProperty("/showErrors");
      var oResult = InterviewLogic.analyze(aCandidates);

      aCandidates.forEach(function (c, i) {
        var o = oResult.byKey[c.rowKey];
        var aMsgs = o.messages.map(function (m) { return this.getText(m.key, m.args); }, this);
        var oState = {
          hasError: bShow && aMsgs.length > 0,
          errors: bShow ? aMsgs.join("; ") : "",
          complete: o.complete,
          dupLocked: !!o.dupLocked,
          isHigh: InterviewLogic.isHighPriority(c.priority),
          summaryMissing: !c.interview.summary || c.interview.summary.trim() === "",
          flagged: !!(c.background.formerPolice || c.background.otherCompanies.length)
        };
        if (JSON.stringify(oState) !== JSON.stringify(c.uiState)) {
          oModel.setProperty("/candidates/" + i + "/uiState", oState);
        }
      }, this);

      var oProgress = {
        done: oResult.done,
        total: oResult.total,
        percent: oResult.total ? Math.round(oResult.done / oResult.total * 100) : 0,
        text: this.getText("progressText", [oResult.done, oResult.total])
      };
      if (JSON.stringify(oProgress) !== JSON.stringify(oModel.getProperty("/progress"))) {
        oModel.setProperty("/progress", oProgress);
      }

      var aCompanies = InterviewLogic.summarizeCompanies(oModel.getProperty("/companies"), aCandidates, oResult.byKey);
      if (JSON.stringify(aCompanies) !== JSON.stringify(oModel.getProperty("/companies"))) {
        oModel.setProperty("/companies", aCompanies);
      }
    },

    /* ====================================================================== */
    /* סינון, מיון וחיפוש                                                     */
    /* ====================================================================== */

    /** חיפוש חופשי (שם / ת"ז / חברה). @param {sap.ui.base.Event} oEvent search/liveChange */
    onCandidateSearch: function (oEvent) {
      var sQuery = (oEvent.getParameter("query") !== undefined
        ? oEvent.getParameter("query") : oEvent.getParameter("newValue")) || "";
      this.getModel("view").setProperty("/filter/query", String(sQuery).trim());
      this._applyFilters();
    },

    /** שינוי בחירת חברה / סטטוס / מיון. */
    onFilterChange: function () {
      this._applyFilters();
    },

    /**
     * לחיצה על שורת חברה בסיכום: מסנן לפי החברה; לחיצה חוזרת על אותה שורה מבטלת.
     * מקור האמת היחיד הוא /filter/company (משותף ל-Select שבסרגל הכלים, לצ'יפ ולכפתור הניקוי).
     * @param {sap.ui.base.Event} oEvent press של שורת החברה (עכבר / Enter / רווח).
     */
    onCompanyPress: function (oEvent) {
      var sId = oEvent.getSource().getBindingContext("view").getObject().companyId;
      var bSame = this.getModel("view").getProperty("/filter/company") === sId;
      this._setCompanyFilter(bSame ? "" : sId, true);
    },

    /** הסרת סינון החברה (צ'יפ / כפתור "הצג את כל החברות"). */
    onClearCompanyFilter: function () {
      this._setCompanyFilter("", false);
    },

    /**
     * @param {string} sId מזהה חברה, או "" לניקוי.
     * @param {boolean} bScroll האם לגלול לטבלת המועמדים אם היא רחוקה מהתצוגה.
     * @private
     */
    _setCompanyFilter: function (sId, bScroll) {
      var oModel = this.getModel("view");
      oModel.setProperty("/filter/company", sId);
      this._applyFilters();
      var oTable = this.byId("candidatesTable");
      var iVisible = oTable.getBinding("items").getLength();
      var oCo = oModel.getProperty("/companies").filter(function (c) { return c.companyId === sId; })[0];
      var sText = sId
        ? this.getText("companyFilterAnnounce", [oCo ? oCo.name : sId, iVisible])
        : this.getText("companyFilterClearedAnnounce", [iVisible]);
      InvisibleMessage.getInstance().announce(sText, "Polite");
      if (sId && bScroll) {
        setTimeout(function () {
          var oDom = oTable.getDomRef();
          if (oDom && oDom.getBoundingClientRect().top > window.innerHeight * 0.45) {
            oDom.scrollIntoView({ block: "start", behavior: "smooth" });
          }
        }, 0);
      }
    },

    /**
     * @private מסמן בטבלת החברות את השורה התואמת ל-/filter/company: מחלקת עיצוב + aria-selected.
     * (הטבלה במצב None ולא SingleSelectMaster: ב-UI5 1.120 מקש Enter על שורה בחירה-כוללת גורם ללולאה אינסופית.)
     */
    _syncCompanySelection: function () {
      var oTable = this.byId("companiesTable");
      if (!oTable) { return; }
      var sId = this.getModel("view").getProperty("/filter/company");
      oTable.getItems().forEach(function (oItem) {
        var bSel = !!sId && oItem.getBindingContext("view").getObject().companyId === sId;
        var fnAria = function () { oItem.$().attr("aria-selected", oItem.hasStyleClass("polRowSelected") ? "true" : "false"); };
        if (!oItem._bPolAria) {
          // רינדור מחדש של השורה (למשל בגלל עדכון highlight) מאפס את התכונה; מחזירים אותה אחרי כל רינדור.
          oItem._bPolAria = true;
          oItem.addEventDelegate({ onAfterRendering: fnAria });
        }
        oItem.toggleStyleClass("polRowSelected", bSel);
        fnAria();
      });
    },

    /** טבלת החברות נבנתה מחדש (רענון נגזרים/טעינה): משחזר את הסימון. */
    onCompaniesUpdateFinished: function () {
      this._syncCompanySelection();
    },

    /** "נקה סינון". */
    onClearFilters: function () {
      this._resetFilters();
    },

    /** מאפס את כל הסינונים והמיון לברירת מחדל. @private */
    _resetFilters: function () {
      this.getModel("view").setProperty("/filter", { query: "", company: "", status: "ALL", sort: "DEFAULT" });
      this._applyFilters();
    },

    /**
     * מחיל סינון ומיון על ה-binding של הטבלה לפי /filter.
     * הסינון על שדות נגזרים (uiState) מוחל מחדש אוטומטית בעדכון הנתונים - ייתכן ששורה תיעלם
     * מייד אחרי שהושלמה (בסינון "טרם הושלמו"). זה מכוון.
     * @private
     */
    _applyFilters: function () {
      var oBinding = this.byId("candidatesTable").getBinding("items");
      if (!oBinding) { return; }
      var oF = this.getModel("view").getProperty("/filter");
      var aFilters = [];

      if (oF.query) {
        aFilters.push(new Filter({
          filters: [
            new Filter("fullName", FilterOperator.Contains, oF.query),
            new Filter("idNumber", FilterOperator.Contains, oF.query),
            new Filter("companyName", FilterOperator.Contains, oF.query)
          ],
          and: false
        }));
      }
      if (oF.company) { aFilters.push(new Filter("companyId", FilterOperator.EQ, oF.company)); }
      switch (oF.status) {
        case "INCOMPLETE": aFilters.push(new Filter("uiState/complete", FilterOperator.EQ, false)); break;
        case "COMPLETE": aFilters.push(new Filter("uiState/complete", FilterOperator.EQ, true)); break;
        case "PRIORITIZED": aFilters.push(new Filter("uiState/isHigh", FilterOperator.EQ, true)); break;
        case "FLAGGED": aFilters.push(new Filter("uiState/flagged", FilterOperator.EQ, true)); break;
        case "FORMER_POLICE": aFilters.push(new Filter("background/formerPolice", FilterOperator.EQ, true)); break;
        case "PREV_TENDER": aFilters.push(new Filter("background/previousTendersCount", FilterOperator.GT, 0)); break;
        default: break;
      }
      oBinding.filter(aFilters);

      var aSorters = [];
      var fnHebrew = function (a, b) { return String(a || "").localeCompare(String(b || ""), "he"); };
      switch (oF.sort) {
        case "SCORE":
          // ציון סופי חסר (null) בסוף
          aSorters.push(new Sorter("interview/finalScore", true, false, function (a, b) {
            var x = typeof a === "number" ? a : -1;
            var y = typeof b === "number" ? b : -1;
            return x - y;
          }));
          break;
        case "PRIORITY":
          // 1..N ואחריהם "ללא תעדוף"
          aSorters.push(new Sorter("priority", false, false, function (a, b) {
            return (a === "" ? 999 : Number(a)) - (b === "" ? 999 : Number(b));
          }));
          break;
        case "NAME": aSorters.push(new Sorter("fullName", false, false, fnHebrew)); break;
        case "COMPANY":
          aSorters.push(new Sorter("companyName", false, false, fnHebrew));
          aSorters.push(new Sorter("fullName", false, false, fnHebrew));
          break;
        default:
          aSorters.push(new Sorter("seq", false)); // סדר המקור (חזרה ממיון אחר)
          break;
      }
      oBinding.sort(aSorters);
      this._syncCompanySelection();
    },

    /** עדכון "מוצגים X מתוך Y" אחרי כל רענון פריטי הטבלה. */
    onTableUpdateFinished: function (oEvent) {
      var oBinding = oEvent.getSource().getBinding("items");
      var oModel = this.getModel("view");
      oModel.setProperty("/visibleCount", oBinding.getLength());
      // כמה מועמדים מוצגים בכל חברה (לשורת סיכום החברות)
      var mVisible = {};
      oBinding.getContexts(0, oBinding.getLength()).forEach(function (oCtx) {
        var sId = oCtx.getObject().companyId;
        mVisible[sId] = (mVisible[sId] || 0) + 1;
      });
      if (JSON.stringify(mVisible) !== JSON.stringify(oModel.getProperty("/companyVisible"))) {
        oModel.setProperty("/companyVisible", mVisible);
      }
    },

    /* ====================================================================== */
    /* בחירת מועמד ותעדוף                                                     */
    /* ====================================================================== */

    /**
     * לחיצה על שורה / על כפתור "פתח": פותח את חלון פרטי המועמד (ראיון, המלצה, רקע וקבצים).
     * @param {sap.ui.base.Event} oEvent אירוע press של השורה או של הכפתור בשורה.
     */
    onOpenCandidate: function (oEvent) {
      this._openCandidateDialog(oEvent.getSource().getBindingContext("view").getPath());
    },

    /**
     * פותח (או מחליף מועמד בתוך) חלון הפרטים. החלון נטען פעם אחת (Fragment) ומחובר
     * למועמד ב-bindElement, כך שכל השדות כותבים ישירות למודל "view".
     * @param {string} sPath נתיב המועמד במודל, למשל "/candidates/2".
     * @param {string} [sTab] לשונית לפתיחה: interview | recommendation | background (ברירת מחדל: ראיון).
     * @returns {Promise<sap.m.Dialog>}
     * @private
     */
    _openCandidateDialog: function (sPath, sTab) {
      this.getModel("view").setProperty("/selectedPath", sPath);
      if (!this._pCandidateDialog) {
        this._pCandidateDialog = Fragment.load({
          id: this.getView().getId(),
          name: "pol.tech.tender.view.CandidateDialog",
          controller: this
        }).then(function (oDialog) {
          this.getView().addDependent(oDialog);
          this._applyTabIcons();
          return oDialog;
        }.bind(this));
      }
      return this._pCandidateDialog.then(function (oDialog) {
        oDialog.bindElement({ path: sPath, model: "view" });
        var bHigh = oDialog.getModel("view").getProperty(sPath + "/uiState/isHigh");
        this.byId("candTabs").setSelectedKey(sTab === "recommendation" && !bHigh ? "interview" : (sTab || "interview"));
        if (!oDialog.isOpen()) { oDialog.open(); }
        return oDialog;
      }.bind(this));
    },

    /**
     * אייקוני תלת-ממד ללשוניות חלון המועמד (Fluent Emoji, רישיון MIT, img/tabs/LICENSE.txt).
     * הכתובת נבנית מנתיב המודול ולא יחסית לדף, כדי שתעבוד גם בהרצה מתוך Launchpad.
     * אייקוני sap-icon שב-XML נשארים כגיבוי אם הקוד הזה לא רץ.
     * @private
     */
    _applyTabIcons: function () {
      var mIcons = {
        interview: "spiral_calendar_3d.png",
        recommendation: "memo_3d.png",
        background: "identification_card_3d.png",
        files: "paperclip_3d.png"
      };
      this.byId("candTabs").getItems().forEach(function (oItem) {
        var sFile = oItem.getKey && mIcons[oItem.getKey()];
        if (sFile) { oItem.setIcon(sap.ui.require.toUrl("pol/tech/tender/img/tabs/" + sFile)); }
      });
    },

    /** סוגר את חלון הפרטים. ההזנות כבר במודל (והטיוטה נשמרת אוטומטית). */
    onCloseCandidate: function () {
      this._pCandidateDialog.then(function (oDialog) { oDialog.close(); });
    },

    /** מעבר למועמד הקודם לפי סדר התצוגה בטבלה. */
    onPrevCandidate: function () { this._stepCandidate(-1); },

    /** מעבר למועמד הבא לפי סדר התצוגה בטבלה. */
    onNextCandidate: function () { this._stepCandidate(1); },

    /**
     * מעבר בין מועמדים לפי הסדר המוצג (אחרי סינון ומיון). בקצוות - ללא שינוי.
     * @param {number} iStep -1 קודם, 1 הבא.
     * @private
     */
    _stepCandidate: function (iStep) {
      var aPaths = this.byId("candidatesTable").getBinding("items").getContexts()
        .map(function (c) { return c.getPath(); });
      var iNext = aPaths.indexOf(this.getModel("view").getProperty("/selectedPath")) + iStep;
      if (iNext >= 0 && iNext < aPaths.length) {
        var sTab = this.byId("candTabs").getSelectedKey();
        this._openCandidateDialog(aPaths[iNext], sTab);
      }
    },

    /**
     * שינוי תעדוף. תעדוף אינו חובה ("" = ללא).
     * בעדיפות 1-3: מוודא שקיימים שדות המלצה (לפי תבנית ה-config) כדי שייפתחו בפאנל.
     * הגנה מכפילות: אם UNIQUE_HIGH_PRIORITY פעיל והעדיפות כבר אצל מועמד אחר - שואל אם להעביר
     * (מבטל אצל הקודם) או לבטל את הבחירה ולהחזיר את הערך הקודם. הבדיקה הסופית נשארת ב"סיים".
     * @param {sap.ui.base.Event} oEvent אירוע change של Select התעדוף.
     */
    onPriorityChange: function (oEvent) {
      var oCtx = oEvent.getSource().getBindingContext("view");
      var oModel = oCtx.getModel();
      var sPath = oCtx.getPath();
      var oCand = oCtx.getObject();
      var oPrev = oEvent.getParameter("previousSelectedItem");
      var sPrevKey = oPrev ? oPrev.getKey() : "";

      if (InterviewLogic.isHighPriority(oCand.priority)) {
        InterviewLogic.ensureRecommendationFields(oCand);
        oModel.setProperty(sPath + "/recommendation", oCand.recommendation);

        var oHolder = InterviewLogic.findPriorityHolder(oModel.getProperty("/candidates"), oCand);
        if (oHolder) {
          var iHolderIdx = oModel.getProperty("/candidates").indexOf(oHolder);
          var sMove = this.getText("btnMove");
          MessageBox.confirm(this.getText("confirmMovePriority", [oCand.priority, oHolder.fullName]), {
            title: this.getText("confirmMoveTitle"),
            actions: [sMove, MessageBox.Action.CANCEL],
            emphasizedAction: sMove,
            onClose: function (sAction) {
              if (sAction === sMove) {
                oModel.setProperty("/candidates/" + iHolderIdx + "/priority", "");
                MessageToast.show(this.getText("priorityMoved", [oCand.priority, oHolder.fullName]));
              } else {
                oModel.setProperty(sPath + "/priority", sPrevKey);
              }
              this._afterEdit();
            }.bind(this)
          });
          return;
        }
      }
      this._afterEdit();
    },

    /* ====================================================================== */
    /* היסטוריה וקבצים                                                        */
    /* ====================================================================== */

    /**
     * פותח חלון "ראיונות קודמים" של המועמד הנבחר (קריאה בלבד).
     * הנתונים: ראיונות של אותה ת"ז במכרזים אחרים (TenderDataService.getPreviousInterviews).
     * TODO: מקור הנתונים האמיתי והרשאות הצגה.
     */
    onShowHistory: function () {
      var oModel = this.getModel("view");
      var oCand = oModel.getProperty(oModel.getProperty("/selectedPath"));
      var sTenderId = oModel.getProperty("/tender/tenderId");

      this.getRawData().then(function (oRaw) {
        var oHistoryModel = new JSONModel({
          title: this.getText("historyTitle", [oCand.fullName]),
          items: TenderDataService.getPreviousInterviews(oRaw, oCand.idNumber, sTenderId)
        });
        if (!this._pHistoryDialog) {
          this._pHistoryDialog = Fragment.load({
            id: this.getView().getId(),
            name: "pol.tech.tender.view.HistoryDialog",
            controller: this
          }).then(function (oDialog) {
            this.getView().addDependent(oDialog);
            return oDialog;
          }.bind(this));
        }
        this._pHistoryDialog.then(function (oDialog) {
          oDialog.setModel(oHistoryModel, "history");
          oDialog.open();
        });
      }.bind(this));
    },

    /** סוגר את חלון ההיסטוריה. */
    onCloseHistory: function () {
      this._pHistoryDialog.then(function (oDialog) { oDialog.close(); });
    },

    /**
     * פתיחת קובץ מצורף (קו"ח/השכלה/נלווה/הצעת מחיר).
     * @param {sap.ui.base.Event} oEvent אירוע press של פריט הקובץ.
     */
    onOpenFile: function (oEvent) {
      this._showFileTodo(oEvent.getSource().getBindingContext("view").getObject());
    },

    /** פתיחת קובץ סיכום המכרז. */
    onOpenTenderSummary: function () {
      this._showFileTodo(this.getModel("view").getProperty("/tender/summaryFile"));
    },

    /** פתיחת קובץ הצעת המחיר של חברה (משורת טבלת החברות). @param {sap.ui.base.Event} oEvent */
    onOpenBidFile: function (oEvent) {
      this._showFileTodo(oEvent.getSource().getBindingContext("view").getObject().bidFile);
    },

    /**
     * פתיחת קובץ. מ-OData: נפתח זרם המדיה (CandidateFileStreamData) בלשונית חדשה.
     * ב-Mock: הודעה בלבד. TODO: תצוגה מקדימה והרשאות.
     * @param {{fileName:string, dmsDocId:string, streamUrl:string}|null} oFile
     * @private
     */
    _showFileTodo: function (oFile) {
      if (oFile && oFile.streamUrl) {
        window.open(oFile.streamUrl, "_blank", "noopener");
      } else if (oFile) {
        MessageToast.show(this.getText("fileOpenTodo", [oFile.fileName + " (" + oFile.dmsDocId + ")"]));
      }
    },

    /* ====================================================================== */
    /* הפק מסמכים (פעולה משנית - קבצים להורדה, ללא שליחה)                      */
    /* ====================================================================== */

    /**
     * פריט בתפריט "הפק מסמכים". מפיק את הקבצים לפי הנתונים הנוכחיים במסך ומציג חלון עם קישורי הורדה.
     * אינו מבצע ולידציית "סיים", אינו משנה מצב מסך, ואינו שולח דבר: מכתבים מופקים רק למועמדים שעוברים ולידציה,
     * ושאר המועמדים מוצגים בחלון כ"דולגו" עם הסיבה.
     * @param {sap.ui.base.Event} oEvent
     */
    onGenerateDocs: function (oEvent) {
      var oModel = this.getModel("view");
      if (oModel.getProperty("/busy")) { return; }
      // הפקת מסמכים רק ממידע שנשמר: אם יש הזנות שלא נשמרו, שומרים קודם
      if (oModel.getProperty("/dirty") && !oModel.getProperty("/readOnly")) {
        if (!this._saveNow()) { return; }
        MessageToast.show(this.getText("savedBeforeGenerate"));
      }
      var sKey = oEvent.getSource().data("want");
      var oWant = {
        placementXlsx: sKey === "all" || sKey === "placementXlsx",
        placementPdf: sKey === "all" || sKey === "placementPdf",
        lettersDocx: sKey === "all" || sKey === "lettersDocx",
        lettersPdf: sKey === "all" || sKey === "lettersPdf"
      };
      var bLetters = oWant.lettersDocx || oWant.lettersPdf;
      var sTenderId = oModel.getProperty("/tender/tenderId");

      oModel.setProperty("/busy", true);
      MessageToast.show(this.getText("genRunning"));
      FinishService.generateDocuments(sTenderId, oModel.getProperty("/candidates"), oWant)
        .then(function (oResult) { return this._showGeneratedDocs(sTenderId, oResult, bLetters); }.bind(this))
        .catch(function (oErr) {
          // eslint-disable-next-line no-console
          console.error(oErr);
          MessageBox.error(this.getText("genError"));
        }.bind(this))
        .finally(function () { oModel.setProperty("/busy", false); });
    },

    /**
     * בונה את מודל "docs" ופותח את חלון המסמכים שהופקו.
     * @param {string} sTenderId
     * @param {Object} oResult תשובת FinishService.generateDocuments
     * @param {boolean} bLetters האם התבקשו מכתבים (רק אז מוצגים מועמדים שדולגו)
     * @returns {Promise}
     * @private
     */
    _showGeneratedDocs: function (sTenderId, oResult, bLetters) {
      var that = this;
      var oDocs = new JSONModel({
        title: this.getText("genDialogTitle", [sTenderId]),
        files: oResult.files.map(function (f) {
          return {
            title: f.kind === "placementForm"
              ? that.getText("genPlacementTitle", [sTenderId])
              : that.getText("genLetterTitle", [f.priority, f.fullName]),
            formatText: that.getText({ xlsx: "genFormatXlsx", docx: "genFormatDocx", pdf: "genFormatPdf" }[f.format]),
            url: f.url
          };
        }),
        skipped: bLetters ? oResult.skipped.map(function (s) {
          return {
            title: that.getText("genSkippedItem", [s.priority, s.fullName]),
            reasons: s.reasons.map(function (r) { return that.getText(r.key, r.args); }).join("; ")
          };
        }) : [],
        errorsText: oResult.errors.map(function (e) { return that.getText("genFileError", [e.file, e.error]); }).join(" "),
        pdfUnavailable: oResult.pdf && oResult.pdf.available === false
      });
      if (!this._pGenerateDocsDialog) {
        this._pGenerateDocsDialog = Fragment.load({
          id: this.getView().getId(),
          name: "pol.tech.tender.view.GenerateDocsDialog",
          controller: this
        }).then(function (oDialog) {
          this.getView().addDependent(oDialog);
          return oDialog;
        }.bind(this));
      }
      return this._pGenerateDocsDialog.then(function (oDialog) {
        oDialog.setModel(oDocs, "docs");
        oDialog.open();
      });
    },

    /** סוגר את חלון המסמכים שהופקו. */
    onCloseGenerateDocs: function () {
      this._pGenerateDocsDialog.then(function (oDialog) { oDialog.close(); });
    },

    /* ====================================================================== */
    /* סיים / בטל מכרז / חזרה                                                 */
    /* ====================================================================== */

    /**
     * כפתור "סיים":
     *  1. מריץ ולידציה מלאה (InterviewLogic.validateFinish) ומפעיל הצגת שגיאות חיה בשורות ובתאים.
     *  2. נכשל: רשימת חוסרים, ובסגירתה מעבר לשורה הבעייתית הראשונה (בחירה + פוקוס בתא החסר).
     *  3. עבר: בקשת אישור מהמשתמש, ואז רצף הסיום (FinishService.finishTender).
     */
    onFinish: function () {
      var oModel = this.getModel("view");
      if (oModel.getProperty("/readOnly") || oModel.getProperty("/busy")) { return; }

      if (!(oModel.getProperty("/candidates") || []).length) {
        MessageBox.information(this.getText("finishNoCandidates"));
        return;
      }
      oModel.setProperty("/showErrors", true);
      this._refreshDerived();
      var aErrors = InterviewLogic.validateFinish(oModel.getProperty("/candidates"));

      if (aErrors.length) {
        MessageBox.error(this.getText("validationSummary", [aErrors.length]), {
          title: this.getText("validationTitle"),
          details: this._buildErrorDetails(aErrors),
          onClose: function () { this._focusFirstError(aErrors); }.bind(this)
        });
        return;
      }

      var sFinish = this.getText("btnConfirmFinish");
      MessageBox.confirm(this.getText("confirmFinishText"), {
        title: this.getText("confirmFinishTitle"),
        actions: [sFinish, this.getText("btnKeepEditing")],
        emphasizedAction: sFinish,
        onClose: function (sAction) {
          if (sAction === sFinish) { this._runFinish(); }
        }.bind(this)
      });
    },

    /**
     * מריץ את רצף הסיום ומטפל בהצלחה/כישלון.
     * הצלחה: מעבר למצב קריאה בלבד, ניקוי טיוטה, וסגירת המסך.
     * כישלון: הודעת שגיאה, המסך נשאר פתוח עם ההזנות (והטיוטה נשמרת).
     * @private
     */
    _runFinish: function () {
      var oModel = this.getModel("view");
      var sTenderId = oModel.getProperty("/tender/tenderId");
      if (!this._saveNow()) { return; } // "סיים" כולל שמירה: אם השמירה נכשלה, לא ממשיכים
      oModel.setProperty("/busy", true);
      FinishService.finishTender(sTenderId, oModel.getProperty("/candidates"))
        .then(function () {
          oModel.setProperty("/tender/existingSystem/ramadFinished", true);
          oModel.setProperty("/tender/status", "D");
          oModel.setProperty("/readOnly", true);
          oModel.setProperty("/readOnlyText", this._readOnlyText(oModel.getProperty("/tender")));
          this._markSent(sTenderId);
          this._releaseLock();
          this._closeCandidateDialog();
          MessageToast.show(this.getText("finishSuccess")); // המסך נשאר פתוח בתצוגה בלבד, עם ההודעה בראשו
        }.bind(this))
        .catch(function (oErr) {
          // eslint-disable-next-line no-console
          console.error(oErr);
          MessageBox.error(this.getText("finishError"));
        }.bind(this))
        .finally(function () { oModel.setProperty("/busy", false); });
    },

    /**
     * כפתור "בטל מכרז": ללא ולידציה וללא חובת הזנה. מבקש אישור וסוגר את המסך.
     * ההזנות שבוצעו עד כה, כולל הטיוטה המקומית, אינן נשמרות.
     * TODO: לוודא מול הלוגיסטיקה אם נדרש עדכון סטטוס/אינדיקציה (ראה FinishService.cancelTender).
     */
    onCancelTender: function () {
      var oModel = this.getModel("view");
      if (oModel.getProperty("/readOnly") || oModel.getProperty("/busy")) { return; }
      var sCancel = this.getText("btnConfirmCancel");
      MessageBox.confirm(this.getText("confirmCancelText"), {
        title: this.getText("confirmCancelTitle"),
        actions: [sCancel, this.getText("btnKeepEditing")],
        emphasizedAction: this.getText("btnKeepEditing"),
        onClose: function (sAction) {
          if (sAction !== sCancel) { return; }
          var sTenderId = oModel.getProperty("/tender/tenderId");
          oModel.setProperty("/busy", true);
          FinishService.cancelTender(sTenderId)
            .then(function () {
              oModel.setProperty("/tender/status", "C");
              oModel.setProperty("/readOnly", true);
              oModel.setProperty("/readOnlyText", this._readOnlyText(oModel.getProperty("/tender")));
              this._markSent(sTenderId);
              this._releaseLock();
              this._closeCandidateDialog();
              MessageToast.show(this.getText("cancelSuccess"));
            }.bind(this))
            .catch(function (oErr) {
              // eslint-disable-next-line no-console
              console.error(oErr);
              MessageBox.error(this.getText("cancelError"));
            }.bind(this))
            .finally(function () { oModel.setProperty("/busy", false); });
        }.bind(this)
      });
    },

    /**
     * אחרי סיום/ביטול מוצלח: אין עוד שינויים שטרם נשלחו - מנקה דגל וטיוטה.
     * @param {string} sTenderId
     * @private
     */
    _markSent: function (sTenderId) {
      this.getModel("view").setProperty("/dirty", false);
      this.getModel("view").setProperty("/draft", { restored: false, restoredText: "", savedText: "" });
      DraftStore.clear(sTenderId);
    },

    /**
     * חזרה למסך 1 (רשימה לפי ת"ז). אם יש שינויים שטרם נשלחו - מבקש אישור (הטיוטה נשמרת מקומית).
     */
    onNavBack: function () {
      if (this.getModel("view").getProperty("/dirty")) {
        var sLeave = this.getText("btnLeave");
        MessageBox.warning(this.getText("leaveText"), {
          title: this.getText("leaveTitle"),
          actions: [sLeave, MessageBox.Action.CANCEL],
          emphasizedAction: MessageBox.Action.CANCEL,
          onClose: function (sAction) {
            if (sAction === sLeave) {
              this.getModel("view").setProperty("/dirty", false); // יציאה מאושרת: בלי אזהרה נוספת
              this.getRouter().navTo("byId", {}, true);
            }
          }.bind(this)
        });
        return;
      }
      this.getRouter().navTo("byId", {}, true);
    },

    /* ====================================================================== */
    /* עזרי ולידציה                                                           */
    /* ====================================================================== */

    /**
     * מעביר את המשתמש לשורה הבעייתית הראשונה (לפי סדר התצוגה): מנקה סינון אם השורה מוסתרת,
     * בוחר אותה, גולל אליה וממקם פוקוס בציון החסר הראשון (או בסיכום הראיון).
     * @param {Array} aErrors פלט validateFinish.
     * @private
     */
    _focusFirstError: function (aErrors) {
      var oTable = this.byId("candidatesTable");
      var mErr = {};
      aErrors.forEach(function (e) { mErr[e.key] = e; });
      var fnFind = function () {
        return oTable.getItems().filter(function (oItem) {
          return mErr[oItem.getBindingContext("view").getObject().rowKey];
        })[0];
      };
      // שגיאות בשורות שהוסתרו ע"י סינון (חברה/חיפוש/סטטוס) אסור שיוסתרו: מנקים את הסינון (המיון נשמר)
      // ומציגים הודעה, כדי שכל החוסרים שמנויים בחלון השגיאה יהיו גלויים וניתנים לתיקון.
      var iVisibleErrors = oTable.getItems().filter(function (oRow) {
        return mErr[oRow.getBindingContext("view").getObject().rowKey];
      }).length;
      if (iVisibleErrors < aErrors.length) {
        var oModel = this.getModel("view");
        oModel.setProperty("/filter/query", "");
        oModel.setProperty("/filter/company", "");
        oModel.setProperty("/filter/status", "ALL");
        this._applyFilters();
        oTable.getBinding("items").getLength(); // סינכרון הרשימה לפני חיפוש חוזר
        MessageToast.show(this.getText("validationFilterCleared"));
      }
      var oItem = fnFind();
      if (!oItem) { return; }

      var oDom = oItem.getDomRef();
      if (oDom && oDom.scrollIntoView) { oDom.scrollIntoView({ block: "center" }); }

      // התא החסר הראשון: Select ציון ריק (4 ה-Select הראשונים; עמודת התעדוף אינה חובה).
      var oEmpty = oItem.getCells().filter(function (c) { return c.isA("sap.m.Select"); })
        .slice(0, config.INTERVIEW_PARAMS.length)
        .filter(function (c) { return c.getSelectedKey() === "" || c.getSelectedKey() === "0"; })[0];
      if (oEmpty) {
        setTimeout(function () { oEmpty.focus(); }, 150);
        return;
      }

      // אחרת החוסר בתוך פרטי המועמד: פותחים את החלון בלשונית הנכונה (סיכום / המלצה / רקע-ניגוד עניינים).
      var aKeys = mErr[oItem.getBindingContext("view").getObject().rowKey].messages
        .map(function (m) { return m.key; });
      var sTab = aKeys.indexOf("valMissingSummary") !== -1 ? "interview"
        : aKeys.indexOf("valMissingRecField") !== -1 ? "recommendation"
          : aKeys.indexOf("valNotInterviewedPriority") !== -1 ? "interview" : "background";
      this._openCandidateDialog(oItem.getBindingContext("view").getPath(), sTab).then(function () {
        if (sTab === "interview") {
          setTimeout(function () { this.byId("summaryArea").focus(); }.bind(this), 250);
        }
      }.bind(this));
    },

    /**
     * בונה HTML של רשימת החוסרים לחלון השגיאה (כל הטקסטים עוברים encode).
     * @param {Array} aErrors
     * @returns {string}
     * @private
     */
    _buildErrorDetails: function (aErrors) {
      return "<ul>" + aErrors.map(function (e) {
        return "<li><strong>" + encodeXML(e.fullName) + " (" + encodeXML(e.idNumber) + ")" +
          (e.companyName ? ", " + encodeXML(e.companyName) : "") + "</strong><ul>" +
          e.messages.map(function (m) {
            return "<li>" + encodeXML(this.getText(m.key, m.args)) + "</li>";
          }, this).join("") + "</ul></li>";
      }, this).join("") + "</ul>";
    }
  });
});
