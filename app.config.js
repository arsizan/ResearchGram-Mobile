/*
 * 6 Dec 2026: the app's settings are in app.json. This file only adds the
 * Firebase file (google-services.json) that Android push notifications need.
 * That file is not in git (see .gitignore): the APK build on EAS gets it from
 * the GOOGLE_SERVICES_JSON file variable, and on this computer it is used
 * only when it is in this folder.
 */
const fs = require("fs");
const path = require("path");

module.exports = ({ config }) => {
  const local = fs.existsSync(path.join(__dirname, "google-services.json")) ? "./google-services.json" : undefined;
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || local;
  if (!googleServicesFile) return config;
  return {
    ...config,
    android: { ...config.android, googleServicesFile },
  };
};
