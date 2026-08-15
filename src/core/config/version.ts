// src/core/config/version.ts
//
// ⚠️ MUST MATCH `versionName` / `versionCode` in android/app/build.gradle.
// Change both together, in the same commit.
//
// Gradle cannot push a value into the JS bundle without a native module, and one
// is not worth adding for two strings. The duplication is deliberate and the
// build.gradle carries the same warning pointing back here.
//
// This exists because it is the only way the shop can tell whether a new APK
// actually installed. They receive builds over WhatsApp; if a sideload silently
// fails, or they tap an older file, every screen looks identical to the version
// they already had. Settings → About names the build so that question has an
// answer on the tablet itself, without a cable.

export const APP_VERSION = '2.8';
export const APP_BUILD = 10;
