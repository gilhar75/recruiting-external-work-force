/**
 * @fileoverview Component ראשי של האפליקציה.
 * מאתחל את ה-Router (המוגדר ב-manifest.json) ואת מודל ה-Mock.
 */
sap.ui.define([
  "sap/ui/core/UIComponent"
], function (UIComponent) {
  "use strict";

  return UIComponent.extend("pol.tech.tender.Component", {
    metadata: {
      manifest: "json",
      interfaces: ["sap.ui.core.IAsyncContentCreation"]
    },

    /**
     * אתחול הרכיב: הפעלת הניווט.
     * הכניסה למסך המכרז נעשית מהמערכת הקיימת עם hash: #/tender/<tenderId>.
     */
    init: function () {
      UIComponent.prototype.init.apply(this, arguments);
      this.getRouter().initialize();
    }
  });
});
