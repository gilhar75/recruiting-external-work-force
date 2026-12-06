/**
 * @fileoverview Controller מסך 1 (מבט מועמד): כניסה עם תעודת זהות בלבד.
 *
 * אחריות:
 *  - הזנת ת"ז (התאמה מדויקת) או שם (לפחות שתי אותיות) ואיתור כל ההגשות של אותו מועמד בכל המכרזים.
 *    אין רשימת מועמדים כללית: חיפוש לפי שם מציג רק התאמות (עד 20) לבחירה.
 *  - הצגת פרופיל המועמד בתוך המסך (סקירה, הופעות במכרזים, ראיונות קודמים, קבצים) עם מעבר למכרז.
 *  - מכרז ישן עם כל מועמדיו נפתח דרך המכרז עצמו (#/tender/<מספר>), לא מכאן.
 *
 * מסך זה לקריאה בלבד: אין בו הזנת נתונים. עריכה מתבצעת במסך המכרז (TenderCandidates).
 */
sap.ui.define([
  "pol/tech/tender/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "sap/ui/core/Fragment",
  "sap/m/MessageToast",
  "pol/tech/tender/model/config",
  "pol/tech/tender/service/TenderDataService",
  "pol/tech/tender/util/Formatter"
], function (BaseController, JSONModel, Fragment, MessageToast, config, TenderDataService, Formatter) {
  "use strict";

  /** מינימום תווים בחיפוש לפי שם, ומספר תוצאות מרבי ברשימת הבחירה (כדי שלא יוצג כל המאגר). */
  var NAME_MIN_CHARS = 2;
  var NAME_MAX_RESULTS = 20;

  return BaseController.extend("pol.tech.tender.controller.CandidatesById", {

    formatter: Formatter,

    /** יוצר את מודל "byId" (מצב החיפוש) ומתחבר לנתיב הבית. */
    onInit: function () {
      this.getView().setModel(new JSONModel(this._initialState()), "byId");
      this.getRouter().getRoute("byId").attachPatternMatched(this._onRouteMatched, this);
    },

    /** @private מצב התחלתי: אין תוצאה, הנחיה להזין ת"ז. */
    _initialState: function () {
      return {
        query: "", valueState: "None", valueStateText: "", found: false, matches: [], matchesTitle: "",
        emptyTitle: this.getText("idPromptTitle"), emptyHint: this.getText("idPromptHint")
      };
    },

    /** בכל כניסה למסך: מאפס את החיפוש. @private */
    _onRouteMatched: function () {
      this._clear();
    },

    /** טקסט פרטי שירות במשטרה (formatter ב-Fragment). */
    formatFormerPoliceDetails: function (sText) {
      return sText ? this.getText("formerPoliceDetails", [sText]) : "";
    },

    /* ====================================================================== */
    /* חיפוש לפי ת"ז                                                          */
    /* ====================================================================== */

    /**
     * כפתור "חפש" / Enter בשדה. ספרות בלבד = ת"ז (התאמה מדויקת). אחרת = חיפוש לפי שם (לפחות שתי אותיות).
     * התאמה אחת מציגה את המועמד ישירות. כמה התאמות מציגות רשימה לבחירה. אין הצגה של כל המועמדים.
     */
    onSearch: function () {
      var oModel = this.getModel("byId");
      var sQuery = (this.byId("idInput").getValue() || "").trim();
      oModel.setProperty("/matches", []);
      oModel.setProperty("/found", false);
      if (!sQuery) { return this._invalid(this.getText("idEmpty")); }
      oModel.setProperty("/valueState", "None");
      oModel.setProperty("/valueStateText", "");
      oModel.setProperty("/query", sQuery);
      var iTok = this._iSearch = (this._iSearch || 0) + 1; // טוקן: תוצאה איטית של חיפוש קודם לא דורסת

      if (/^\d+$/.test(sQuery)) {
        this._loadCandidate(sQuery).then(function (oCand) {
          if (iTok !== this._iSearch) { return; }
          if (!oCand) {
            this._showEmpty(this.getText("idNotFoundTitle", [sQuery]), this.getText("idNotFoundHint"));
          } else {
            this._showProfile(oCand);
          }
        }.bind(this)).catch(this._onSearchError.bind(this, iTok));
        return;
      }
      if (sQuery.length < NAME_MIN_CHARS) { return this._invalid(this.getText("nameTooShort", [NAME_MIN_CHARS])); }

      this._searchByName(sQuery).then(function (aMatches) {
        if (iTok !== this._iSearch) { return; }
        if (aMatches.length === 0) {
          this._showEmpty(this.getText("nameNotFoundTitle", [sQuery]), this.getText("nameNotFoundHint"));
        } else if (aMatches.length === 1) {
          this.onPickById(aMatches[0].idNumber);
        } else {
          var bCut = aMatches.length > NAME_MAX_RESULTS;
          oModel.setProperty("/matches", aMatches.slice(0, NAME_MAX_RESULTS));
          oModel.setProperty("/matchesTitle", bCut
            ? this.getText("nameMatchesCut", [NAME_MAX_RESULTS])
            : this.getText("nameMatches", [aMatches.length]));
        }
      }.bind(this)).catch(this._onSearchError.bind(this, iTok));
    },

    /** @private כישלון בקריאת נתונים: הודעה במקום "תקיעה" שקטה. */
    _onSearchError: function (iTok, oErr) {
      if (iTok !== this._iSearch) { return; }
      // eslint-disable-next-line no-console
      console.error(oErr);
      this._showEmpty(this.getText("loadError"), this.getText("loadErrorHint"));
    },

    /** בחירת מועמד מרשימת ההתאמות. @param {sap.ui.base.Event} oEvent */
    onPickMatch: function (oEvent) {
      this.onPickById(oEvent.getSource().getBindingContext("byId").getProperty("idNumber"));
    },

    /** טוען ומציג מועמד לפי ת"ז (אחרי בחירה מרשימה). @param {string} sId */
    onPickById: function (sId) {
      this.getModel("byId").setProperty("/matches", []);
      var iTok = this._iSearch = (this._iSearch || 0) + 1;
      this._loadCandidate(sId).then(function (oCand) {
        if (iTok === this._iSearch && oCand) { this._showProfile(oCand); }
      }.bind(this)).catch(this._onSearchError.bind(this, iTok));
    },

    /** @private שגיאת קלט בשדה החיפוש. */
    _invalid: function (sText) {
      var oModel = this.getModel("byId");
      oModel.setProperty("/valueState", "Error");
      oModel.setProperty("/valueStateText", sText);
      this._showEmpty(this.getText("idPromptTitle"), this.getText("idPromptHint"));
    },

    /**
     * חיפוש מועמדים לפי שם (מכיל). ב-OData: שאילתה לפי CandName. ב-Mock: חיפוש בכל המכרזים.
     * @param {string} sName
     * @returns {Promise<Array<{idNumber:string, fullName:string}>>} מועמדים ייחודיים לפי ת"ז, ממוינים לפי שם.
     * @private
     */
    _searchByName: function (sName) {
      return this.searchCandidatesByName(sName).then(function (aList) {
        var m = {};
        aList.forEach(function (c) { m[c.idNumber] = c; });
        return Object.keys(m).map(function (k) { return m[k]; })
          .sort(function (x, y) { return String(x.fullName).localeCompare(String(y.fullName), "he"); });
      });
    },

    /**
     * טוען את כל ההגשות של ת"ז אחת. ב-OData: שאילתה לפי CandId. ב-Mock: חיפוש בכל המכרזים.
     * @param {string} sId ת"ז (התאמה מדויקת).
     * @returns {Promise<Object|null>} רשומת מועמד (כמו getCandidatesById) או null.
     * @private
     */
    _loadCandidate: function (sId) {
      return this.getRawDataByCandidate(sId).then(function (oRaw) {
        return TenderDataService.getCandidatesById(oRaw).filter(function (c) { return c.idNumber === sId; })[0] || null;
      });
    },

    /** "נקה": חזרה למצב התחלתי. */
    onClear: function () { this._clear(); },

    /** @private */
    _clear: function () {
      this._iSearch = (this._iSearch || 0) + 1; // מבטל חיפוש שבדרך
      this.getModel("byId").setData(this._initialState());
    },

    /** @private מציג הודעת "אין תוצאה" / הנחיה. */
    _showEmpty: function (sTitle, sHint) {
      var oModel = this.getModel("byId");
      oModel.setProperty("/found", false);
      oModel.setProperty("/emptyTitle", sTitle);
      oModel.setProperty("/emptyHint", sHint);
    },

    /* ====================================================================== */
    /* פרופיל מועמד (בתוך המסך)                                               */
    /* ====================================================================== */

    /**
     * מציג את פרופיל המועמד. התוכן (Fragment) נטען פעם אחת ומקבל את המועמד במודל "profile".
     * @param {Object} oCand
     * @private
     */
    _showProfile: function (oCand) {
      var oHost = this.byId("profileHost");
      if (!this._pProfile) {
        this._pProfile = Fragment.load({
          id: this.getView().getId(),
          name: "pol.tech.tender.view.ProfileContent",
          controller: this
        }).then(function (oContent) {
          oHost.addItem(oContent);
          return oContent;
        });
      }
      this._pProfile.then(function () {
        // הנתונים תחת /p; bindElement נדרש כדי שנתיבים יחסיים ב-Fragment (למשל fullName) ייפתרו.
        oHost.setModel(new JSONModel({ p: oCand }), "profile");
        oHost.bindElement({ path: "/p", model: "profile" });
        this.byId("profileTabs").setSelectedKey("overview");
        this.getModel("byId").setProperty("/found", true);
      }.bind(this));
    },

    /**
     * מעבר למכרז מתוך שורת הופעה. מכרז סגור או שהרמ"ד סיים נפתח בקריאה בלבד
     * (נקבע במסך המכרז לפי TenderDataService.isTenderLocked).
     * @param {sap.ui.base.Event} oEvent
     */
    onOpenTender: function (oEvent) {
      var oApp = oEvent.getSource().getBindingContext("profile").getObject();
      this.getRouter().navTo("byTender", { tenderId: oApp.tenderId });
    },

    /**
     * פתיחת קובץ מהקרוסלה. מ-OData: זרם המדיה בלשונית חדשה. ב-Mock: הודעה בלבד.
     * @param {sap.ui.base.Event} oEvent
     */
    onOpenFile: function (oEvent) {
      var oFile = oEvent.getSource().getBindingContext("profile").getObject();
      if (oFile.streamUrl) {
        window.open(oFile.streamUrl, "_blank", "noopener");
      } else {
        MessageToast.show(this.getText("fileOpenTodo", [oFile.fileName + " (" + oFile.dmsDocId + ")"]));
      }
    }
  });
});
