/**
 * @fileoverview Controller בסיס משותף: קיצורי גישה ל-Router, למודלים ולטקסטים (i18n).
 */
sap.ui.define([
  "sap/ui/core/mvc/Controller",
  "sap/ui/core/UIComponent",
  "pol/tech/tender/model/config",
  "pol/tech/tender/service/ODataTenderService"
], function (Controller, UIComponent, config, ODataTenderService) {
  "use strict";

  return Controller.extend("pol.tech.tender.controller.BaseController", {

    /** @returns {sap.ui.core.routing.Router} ה-Router של האפליקציה. */
    getRouter: function () {
      return UIComponent.getRouterFor(this);
    },

    /**
     * @param {string} [sName] שם מודל (ללא שם = מודל ברירת מחדל של ה-View).
     * @returns {sap.ui.model.Model}
     */
    getModel: function (sName) {
      return this.getView().getModel(sName);
    },

    /**
     * טקסט מתורגם מקובץ i18n.
     * @param {string} sKey מפתח
     * @param {Array} [aArgs] פרמטרים להחלפה ב-{0}, {1}...
     * @returns {string}
     */
    getText: function (sKey, aArgs) {
      return this.getOwnerComponent().getModel("i18n").getResourceBundle().getText(sKey, aArgs);
    },

    /**
     * ממתין לטעינת נתוני ה-Mock (JSONModel נטען אסינכרונית) ואז מחזיר את תוכנם.
     * עם config.ODATA_ENABLED ומספר מכרז: טוען מה-OData וממפה למבנה הגולמי הקיים (ODataTenderService).
     * @param {string} [sTenderId] מספר מכרז (נדרש לטעינה מ-OData).
     * @returns {Promise<Object>} תוכן מודל "tenders" (או מבנה זהה מה-OData).
     */
    getRawData: function (sTenderId) {
      if (config.ODATA_ENABLED && sTenderId) {
        return ODataTenderService.loadRaw(sTenderId);
      }
      var oModel = this.getOwnerComponent().getModel("tenders");
      return oModel.dataLoaded().then(function () { return oModel.getData(); });
    },

    /**
     * כל ההגשות של ת"ז אחת (מסך 1). OData: שאילתה לפי CandId. Mock: כל המכרזים בקובץ.
     * @param {string} sCandId
     * @returns {Promise<Object>} מבנה גולמי (tenders[] עם המועמד בלבד ב-OData).
     */
    getRawDataByCandidate: function (sCandId) {
      if (config.ODATA_ENABLED) {
        return ODataTenderService.loadRawByCandidate(sCandId);
      }
      return this.getRawData();
    },

    /**
     * חיפוש מועמדים לפי שם (מכיל). OData: שאילתה על TenderCandidateSet לפי CandName. Mock: כל המכרזים בקובץ.
     * @param {string} sName
     * @returns {Promise<Array<{idNumber:string, fullName:string}>>}
     */
    searchCandidatesByName: function (sName) {
      if (config.ODATA_ENABLED) {
        return ODataTenderService.searchByName(sName);
      }
      return this.getRawData().then(function (oRaw) {
        var sLower = String(sName).toLowerCase();
        var aOut = [];
        oRaw.tenders.forEach(function (t) {
          t.companies.forEach(function (co) {
            co.candidates.forEach(function (c) {
              if (String(c.fullName).toLowerCase().indexOf(sLower) >= 0) {
                aOut.push({ idNumber: c.idNumber, fullName: c.fullName });
              }
            });
          });
        });
        return aOut;
      });
    }
  });
});
