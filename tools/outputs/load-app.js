/**
 * Loads the app's sap.ui.define modules (config, InterviewLogic, FinishService, UserService) in plain Node via a tiny
 * define shim, so the output generator uses exactly the same builders / validation as the UI. Also loads mock data and i18n.
 * Development stand-in only (see tools/outputs/index.js).
 */
"use strict";
const fs = require("fs");
const path = require("path");

const APP = path.resolve(__dirname, "..", "..", "webapp");
const NS = "pol/tech/tender/";

function createLoader() {
  const mods = {};
  let last;
  const sandboxSap = { ui: { define(deps, fn) { last = { deps, fn }; } } };
  function load(name) {
    if (mods[name]) { return mods[name]; }
    const file = path.join(APP, name.replace(NS, "") + ".js");
    // eslint-disable-next-line no-new-func
    new Function("sap", fs.readFileSync(file, "utf8"))(sandboxSap);
    const def = last;
    mods[name] = def.fn.apply(null, def.deps.map(load));
    return mods[name];
  }
  return load;
}

/** Parses i18n.properties (UTF-8, key=value). */
function loadI18n() {
  const map = {};
  fs.readFileSync(path.join(APP, "i18n", "i18n.properties"), "utf8").split(/\r?\n/).forEach(l => {
    const m = l.match(/^\s*([^#!=\s][^=]*?)\s*=\s*(.*)$/);
    if (m) { map[m[1]] = m[2]; }
  });
  return {
    get: (key, args) => String(map[key] === undefined ? key : map[key])
      .replace(/\{(\d+)\}/g, (_, i) => (args && args[i] !== undefined ? args[i] : ""))
  };
}

function loadApp() {
  const load = createLoader();
  return {
    config: load(NS + "model/config"),
    InterviewLogic: load(NS + "util/InterviewLogic"),
    FinishService: load(NS + "service/FinishService"),
    UserService: load(NS + "service/UserService"),
    mockData: JSON.parse(fs.readFileSync(path.join(APP, "model", "mockData.json"), "utf8")),
    i18n: loadI18n()
  };
}

module.exports = { loadApp };
