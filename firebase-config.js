/**
 * =====================================================================
 * HybridShield - Core Firebase & Hybrid AI Configuration
 * Implements Official Firebase AI Logic, App Check, Auth & Firestore.
 * =====================================================================
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { initializeAppCheck, getToken, ReCaptchaEnterpriseProvider, ReCaptchaV3Provider } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app-check.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { getRemoteConfig, fetchAndActivate, getValue } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-remote-config.js";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-ai.js";

// Firebase project settings (the web config is a public project identifier; restrict the API key by HTTP referrer)
export const firebaseConfig = {
  apiKey: "AIzaSyCSxpC5aOyhoyP4wQ2pXKCDVJS5Krauz8s",
  authDomain: "hybrid-shield-soc.firebaseapp.com",
  projectId: "hybrid-shield-soc",
  storageBucket: "hybrid-shield-soc.firebasestorage.app",
  messagingSenderId: "156085028201",
  appId: "1:156085028201:web:2a0190fa8f57adaa00e9f8",
  measurementId: "G-9X1QBQRJMC"
};

// 1. App Check ---------------------------------------------------------------------------------------------
// Two ways to attest, and NEITHER secret lives in the (public) repository:
//  a) reCAPTCHA Enterprise (Fraud Defense) SITE key (public by design, safe to commit): the right choice for the live site.
//     Create a website key in Google Cloud, register it in Firebase Console > App Check (provider: Fraud Defense).
//  b) An optional, git-ignored file `debug-token.js` (loaded by index.html) that sets self.FIREBASE_APPCHECK_DEBUG_TOKEN.
//     It is NOT in the repo (see .gitignore). It is deployed to Hosting only with the live demo (competition token, revoked after judging) and it wins over (a) when present.
export const RECAPTCHA_SITE_KEY = "6LfOxx8uAAAAAKLV-BoYtFINL0tbTbKOnh2eQF4E";
// MUST match the key type registered in Firebase Console > App Check: "enterprise" (reCAPTCHA Enterprise / Fraud Defense key) or "v3" (classic reCAPTCHA v3 key).
// A mismatch makes every App Check token fail, so every Firebase AI Logic call is rejected.
export const RECAPTCHA_PROVIDER = "enterprise"; // must match the provider registered in Firebase Console > App Check ("enterprise" = Fraud Defense section; "v3" = classic reCAPTCHA section)
export const appCheckState = { mode: "unconfigured", provider: RECAPTCHA_PROVIDER, token: "unknown", error: "" };
let appCheckInstance = null; // mode: "debug" | "recaptcha" | "unconfigured"

// debug-token.js (optional, untracked) is loaded by index.html as a classic <script> BEFORE this module runs.
const hasDebugToken = typeof self !== "undefined" && !!self.FIREBASE_APPCHECK_DEBUG_TOKEN;
const hasSiteKey = !!RECAPTCHA_SITE_KEY && !RECAPTCHA_SITE_KEY.startsWith("REPLACE_");

// 2. Initialize the Firebase app
export const app = initializeApp(firebaseConfig);

if (hasDebugToken || hasSiteKey) {
  try {
    // While a debug token is set the SDK uses it and the reCAPTCHA key is not exercised.
    appCheckInstance = initializeAppCheck(app, {
      provider: new (RECAPTCHA_PROVIDER === "v3" ? ReCaptchaV3Provider : ReCaptchaEnterpriseProvider)(hasSiteKey ? RECAPTCHA_SITE_KEY : "debug-token-in-use"),
      isTokenAutoRefreshEnabled: true
    });
    appCheckState.mode = hasDebugToken ? "debug" : "recaptcha";
  } catch (err) {
    console.warn("[AppCheck] Initialization failed:", err.message);
  }
} else {
  console.warn("[AppCheck] No reCAPTCHA site key and no debug-token.js: Firebase AI Logic requests will be rejected.");
}

// 3. Initialize Authentication
export const auth = getAuth(app);

// 4. Initialize Firestore with a persistent local cache
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) // works with several tabs open
});

// Gemini 2.5 models are deprecated: shut down on the Agent Platform API in Oct 2026, and on the Gemini Developer API (the
// backend used here) requests are rerouted to newer models from Dec 1, 2026. The live value comes from Remote Config:
// never publish a gemini-2.5-* name there.
// gemini-3.5-flash-lite and gemini-3.8-flash are listed as "billing not required" (Spark / Gemini Developer API free tier) on
// https://firebase.google.com/docs/ai-logic/models . If the primary model is rate-limited or rejected, the app retries the
// models below (3.8 Flash, then 3.1 Flash-Lite) before falling back to the local rule engine.
export const DEFAULT_CLOUD_MODEL = "gemini-3.5-flash-lite";
export const FALLBACK_CLOUD_MODELS = ["gemini-3.8-flash", "gemini-3.1-flash-lite"];
export const CLOUD_MODEL_TIMEOUT_MS = 10000;

export function getCloudCandidateModels(remoteSettings = {}) {
  const primary =
    (typeof remoteSettings?.cloudModel === "string" && remoteSettings.cloudModel.trim()) ||
    DEFAULT_CLOUD_MODEL;

  const candidates = [primary, ...(Array.isArray(FALLBACK_CLOUD_MODELS) ? FALLBACK_CLOUD_MODELS : [])]
    .map((m) => (typeof m === "string" ? m.trim() : ""))
    .filter(Boolean);

  return [...new Set(candidates)];
}

// 5. Initialize Remote Config
export const remoteConfig = getRemoteConfig(app);
remoteConfig.settings.minimumFetchIntervalMillis = 60000;
remoteConfig.defaultConfig = {
  enable_cloud_routing: true,
  pre_filter_benign_event: "4624",
  cloud_model_name: DEFAULT_CLOUD_MODEL,
  soc_system_prompt: "You are HybridShield SOC Enterprise Engine. Analyze the exact Windows Security Log provided and output Threat Level, Root Cause and Remediation. Do not write scripts, commands or URLs: response playbooks are generated by the local engine."
};

// 6. Initialize the official Firebase AI Logic SDK (no mocks or simulation)
export const ai = getAI(app, { backend: new GoogleAIBackend() });

// Official Firebase AI Logic hybrid inference: the SDK is the router.
//  - cloud consent given -> PREFER_ON_DEVICE (Gemini Nano first; SDK falls back to the cloud model,
//                           which only ever receives REDACTED text)
//  - no consent          -> ONLY_ON_DEVICE (strict, never leaves the device)
//  - forceCloud          -> ONLY_IN_CLOUD (aggregated, anonymized fleet report)
// Model instances are cached so initializeDeviceModel() runs once per configuration.
const modelCache = new Map();
export function getHybridModel({ cloudConsent = false, forceCloud = false, modelName, systemPrompt } = {}) {
  const mode = forceCloud ? InferenceMode.ONLY_IN_CLOUD
    : cloudConsent ? InferenceMode.PREFER_ON_DEVICE
    : InferenceMode.ONLY_ON_DEVICE;
  const modeName = forceCloud ? "ONLY_IN_CLOUD" : cloudConsent ? "PREFER_ON_DEVICE" : "ONLY_ON_DEVICE";
  const cloudModel = mode !== InferenceMode.ONLY_ON_DEVICE ? (modelName || DEFAULT_CLOUD_MODEL) : "";
  // The strict on-device instance never uses the cloud model or the system prompt (those only feed inCloudParams), so it
  // gets ONE fixed key: warm-up, demo and router all share the same instance and initializeDeviceModel() runs once.
  const key = mode === InferenceMode.ONLY_ON_DEVICE ? "ONLY_ON_DEVICE" : [modeName, cloudModel, systemPrompt || ""].join("|");
  let model = modelCache.get(key);
  if (!model) {
    // Chrome deprecated the temperature / topK session options outside extensions: on a web page they are ignored and Chrome
    // logs a warning for every session. They are therefore not passed. JSON stability comes from the prompt and from the
    // app's own validation / salvage of the model output.
    const params = { mode };
    if (cloudModel) params.inCloudParams = { model: cloudModel, systemInstruction: systemPrompt };
    model = getGenerativeModel(ai, params);
    modelCache.set(key, model);
  }
  return { model, modeName };
}

// Official guidance: call initializeDeviceModel() from a user interaction and BEFORE the first request.
// Without it, PREFER_ON_DEVICE silently falls back to the cloud and ONLY_ON_DEVICE throws.
const deviceReady = new WeakMap();
export function prepareDeviceModel(model, onProgress) {
  if (typeof model.initializeDeviceModel !== "function") return Promise.resolve({ ok: true, skipped: true });
  if (!deviceReady.has(model)) {
    deviceReady.set(model, model.initializeDeviceModel(onProgress).then(
      () => ({ ok: true }),
      (error) => { deviceReady.delete(model); return { ok: false, error }; }
    ));
  }
  return deviceReady.get(model);
}

// Where did the SDK actually run the request? ("on_device" | "in_cloud" | fallback)
export function inferenceSourceOf(response, fallback = "unknown") {
  const s = String(response?.inferenceSource ?? "").toLowerCase();
  if (s.includes("device")) return "on_device";
  if (s.includes("cloud")) return "in_cloud";
  return fallback;
}

// Never let a dead network hold the app hostage
const withTimeout = (p, ms, label) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} timeout`)), ms))]);

// Real App Check test: asks for a token now, so a wrong provider type / wrong key / unregistered domain is reported
// immediately instead of silently making every cloud AI call fail ("no AI").
export async function probeAppCheck() {
  if (!appCheckInstance) { appCheckState.token = "failed"; appCheckState.error = "App Check is not initialized"; return { ok: false, error: appCheckState.error }; }
  if (typeof navigator !== "undefined" && !navigator.onLine) { appCheckState.token = "unknown"; return { ok: true, skipped: true }; }
  try {
    await withTimeout(getToken(appCheckInstance, false), 10000, "App Check token");
    appCheckState.token = "ok"; appCheckState.error = "";
    return { ok: true };
  } catch (e) {
    appCheckState.token = "failed";
    appCheckState.error = String(e?.message || e).replace(/\s+/g, " ").slice(0, 160);
    return { ok: false, error: appCheckState.error };
  }
}

// After a slow restore / sign-in the app has already started without an analyst. Finish the job in the background (no timeout):
// app.js listens to onAuthStateChanged and switches the ledger to the real analyst the moment it arrives. Without this, a
// first-time visitor whose restore took longer than 3s would never sign in and every ledger write would be denied by the rules.
let authRecovery = null;
function recoverAuthInBackground() {
  if (authRecovery) return authRecovery;
  authRecovery = (async () => {
    try {
      await auth.authStateReady();
      if (!auth.currentUser) {
        if (navigator.onLine) await signInAnonymously(auth);
        else window.addEventListener("online", () => { authRecovery = null; recoverAuthInBackground(); }, { once: true });
      }
    } catch (e) {
      console.warn("[Auth] Background sign-in failed:", e.message);
      authRecovery = null;
    }
  })();
  return authRecovery;
}

// Service initialization (Auth + Remote Config). Works offline: restores the locally stored user without a network.
export async function initFirebaseServices() {
  let analystId = "offline-local-analyst";
  try {
    await withTimeout(auth.authStateReady(), 3000, "auth restore");
    if (auth.currentUser) analystId = auth.currentUser.uid;
    else if (navigator.onLine) analystId = (await withTimeout(signInAnonymously(auth), 6000, "anonymous sign-in")).user.uid;
    else console.warn("[Auth] Offline and no saved session: connect once to sign in.");
  } catch (e) {
    console.warn("[Auth] Not ready in time (" + e.message + "): starting without an analyst, finishing sign-in in the background.");
    recoverAuthInBackground();
  }

  try {
    if (navigator.onLine) await withTimeout(fetchAndActivate(remoteConfig), 6000, "remote config");
  } catch (e) {
    console.warn("[RemoteConfig] Using cached/default parameters.");
  }

  const fetchedModel = getValue(remoteConfig, "cloud_model_name").asString().trim();
  const fetchedPrompt = getValue(remoteConfig, "soc_system_prompt").asString().trim();

  return {
    analystId,
    config: {
      enableCloud: getValue(remoteConfig, "enable_cloud_routing").asBoolean(),
      benignEvent: getValue(remoteConfig, "pre_filter_benign_event").asString(),
      cloudModel: fetchedModel || DEFAULT_CLOUD_MODEL,
      systemPrompt: fetchedPrompt || remoteConfig.defaultConfig.soc_system_prompt
    }
  };
}