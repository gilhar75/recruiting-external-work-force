/**
 * @fileoverview פרטי המשתמש המחובר (הרמ"ד). משמשים במכתב ההמלצה כפרטי המראיין והקצין המאשר,
 * ובטופס ההשמה כפרטי החותם.
 *
 * כרגע STUB עם נתוני דמו.
 * TODO: לשלוף מ-SAP (שירות OData / פרטי משתמש מחובר + נתוני HR: שם, תפקיד, מחלקה/אגף, דרגה, נייד).
 *       לאשר מול אוריאל מאיפה מגיעים דרגה ונייד.
 */
sap.ui.define([], function () {
  "use strict";

  return {
    /**
     * @returns {Promise<{name:string, role:string, rank:string, dept:string, phone:string}>}
     */
    getCurrentUser: function () {
      return Promise.resolve({
        name: "רמ\"ד לדוגמה",
        role: "רמ\"ד מחשוב ERP",
        rank: "",
        dept: "מחשוב ERP",
        phone: ""
      });
    }
  };
});
