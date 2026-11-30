<div align="center">

# HybridShield

### Privacy-first, hybrid-AI security triage

**On-device first. Cloud only with consent. Always an answer.**

[**Live demo**](https://hybrid-shield-soc.firebaseapp.com) &nbsp;·&nbsp; [How it works](#how-it-works) &nbsp;·&nbsp; [Privacy model](#privacy-model) &nbsp;·&nbsp; [Try it](#try-it-in-60-seconds) &nbsp;·&nbsp; [Install Nano](#install-gemini-nano-in-chrome) &nbsp;·&nbsp; [Run locally](#run-it-locally) &nbsp;·&nbsp; [Transparency](#transparency-by-design)

![Firebase AI Logic](https://img.shields.io/badge/Firebase-AI%20Logic-FFCA28?logo=firebase&logoColor=black)
![Gemini Nano](https://img.shields.io/badge/Gemini%20Nano-on--device-4285F4?logo=google&logoColor=white)
![App Check](https://img.shields.io/badge/Firebase-App%20Check-34A853)
![Firestore](https://img.shields.io/badge/Cloud-Firestore-FF6F00)
![Remote Config](https://img.shields.io/badge/Firebase-Remote%20Config-7E57C2)
![Offline](https://img.shields.io/badge/Offline-ready-6E40C9)
![Built for](https://img.shields.io/badge/%23BuildHybridAI-2026-111111)

![HybridShield dashboard](docs/screenshot.png)

</div>

---

## Overview

Security analysts triage Windows Security Event logs full of sensitive data: IP addresses, usernames, hostnames, SIDs. Sending that data to a cloud model is often not an option.

**HybridShield** analyzes each log with **Gemini Nano running in the browser**, through the official Firebase AI Logic hybrid inference SDK. Sensitive identifiers are redacted locally before any model sees them. If the analyst explicitly opts in, the app can escalate to cloud Gemini, and even then it only sends the redacted text. When no AI is available at all, a deterministic **local rule engine** still delivers a complete result with a ready-to-use response playbook.

The result is a SOC assistant that works on any machine, protects the data by default, and never leaves the analyst without an answer.

### At a glance

| | |
|---|---|
| **Problem** | Log triage needs AI help, but raw security logs cannot be sent to the cloud |
| **Approach** | Hybrid inference: Gemini Nano on-device first, redacted cloud fallback with consent, deterministic local engine as the last resort |
| **Platform** | Web (Chrome Desktop), Firebase AI Logic + Gemini Nano |
| **Firebase products** | AI Logic, App Check, Authentication, Firestore, Remote Config, Hosting |
| **Trust model** | Every result is labeled with the engine that produced it, and routing claims are verified against the network log |

## Key capabilities

| Capability | What it does |
|---|---|
| **Hybrid inference** | `ONLY_ON_DEVICE` / `PREFER_ON_DEVICE` / `ONLY_IN_CLOUD` chosen by consent and availability through the Firebase AI Logic SDK. Gemini Nano is initialized from a user click, as the docs require |
| **Local privacy guard** | IPs, MACs, SIDs, user accounts and paths are redacted in the browser before any model or cloud call |
| **Verified routing** | Every "served on-device / in cloud" claim is checked against the SDK's `inferenceSource` and the browser's own network log. The UI never guesses |
| **Resilient by design** | Remote Config drives a cloud model chain with automatic retry on quota (429) errors, then the local rule engine. Analysts always get a result |
| **Output validation** | A severity floor from the rule baseline corrects under-rated results, and inconsistent or off-topic output is replaced and logged |
| **Local response playbooks** | Containment and remediation playbooks come from the local engine. The model is instructed not to write scripts or URLs, and output is validated |
| **Hash-chained incident ledger** | Incidents are stored in Firestore with a hash chain (`ledgerHash` / `prevHash`), computed client-side, under strict schema-validated security rules |
| **Offline-ready** | Self-hosted Firebase SDK, fonts and Tailwind plus a service worker: a local clone runs with no internet, and the hosted app works offline after the first load. Gemini Nano needs a one-time model download |
| **Guided demo** | One click runs three scenarios (1 pre-filter + 2 AI, streamed live), warms up Nano once, and asks consent before any cloud call |

## How it works

```mermaid
flowchart LR
    A[Windows log] --> B[Local privacy guard<br/>redaction in browser]
    B --> C{Gemini Nano<br/>available?}
    C -- yes --> D[On-device inference<br/>Firebase AI Logic]
    C -- no --> E{Cloud consent?}
    E -- yes --> F[Cloud Gemini<br/>redacted text only]
    E -- no --> G[Local rule engine]
    F -- quota / error --> G
    D --> H[Validator + local playbooks]
    F --> H
    G --> H
    H --> I[(Firestore<br/>hash-chained ledger)]
```

1. **Pre-filter.** Routine events (for example Event ID 4624) skip the model entirely, driven by Remote Config.
2. **Redact.** The privacy guard removes identifiers in the browser. The analyst can compare the original and the redacted text side by side (*Privacy Proof*).
3. **Route.** The SDK runs Gemini Nano on-device when it is available. With consent, a cloud model chain is the fallback. Without either, the local rule engine answers.
4. **Validate.** A severity floor and consistency checks correct or replace weak model output.
5. **Respond.** Playbooks come from the local engine.
6. **Record.** The sanitized result is stored in Firestore and chained by hash.

## Privacy model

- **Local by default.** Without consent, inference runs `ONLY_ON_DEVICE`: no AI Logic request leaves the browser.
- **Consent is explicit.** Cloud escalation requires ticking *Allow redacted cloud escalation*.
- **Redaction comes first.** Cloud models only ever receive locally redacted text.
- **Fleet reports are anonymized.** Drill 3 (`ONLY_IN_CLOUD`) sends aggregated counts only.
- **Incident records are redacted too.** What is synced to Firestore is the sanitized log, scoped per analyst by security rules (`analystId == auth.uid`).
- **No secrets in the repository.** The Firebase web config is a public project identifier, and the project uses Firebase App Check to protect Firebase AI Logic requests.

## Try it in 60 seconds

1. Open the [live demo](https://hybrid-shield-soc.firebaseapp.com) in a regular **Chrome Desktop** window (not Incognito).
2. Click **Run Guided Demo**.

### Install Gemini Nano in Chrome

Gemini Nano is not bundled with the app: Chrome downloads it once, and after that it runs on your device without any network. Without it HybridShield still works (cloud Gemini with consent, otherwise the local rule engine), but the on-device path is the point of the project.

**Requirements** (from Chrome's [Prompt API documentation](https://developer.chrome.com/docs/ai/prompt-api))

| | |
|---|---|
| Browser | Chrome Desktop **148 or newer**, in a regular (non-Incognito) window |
| OS | Windows 10/11, macOS 13+, Linux, or ChromeOS on a Chromebook Plus. Android and iOS are not supported |
| Storage | At least **22 GB free** on the drive that holds your Chrome profile. The model itself is much smaller; if free space later drops below 10 GB, Chrome removes it and downloads it again once space is available |
| Hardware | A GPU with strictly more than 4 GB of VRAM, **or** a CPU with 16 GB of RAM and 4+ cores |
| Network | An unmetered connection, needed **only for the download** |

**Steps**

1. Update Chrome to 148 or newer (`chrome://settings/help`). From version 148 the Prompt API needs no flags. For older versions see *Older Chrome versions* below.
2. Open the app in a regular Chrome Desktop window: the [live demo](https://hybrid-shield-soc.firebaseapp.com) or `http://localhost:3000`.
3. Click **Run Guided Demo**. If the model is not installed yet, the app starts the download from your click (Chrome requires a user gesture) and shows the progress in the app log (`Gemini Nano download: NN%`).
4. Follow the download at `chrome://on-device-internals` (model status and size).
5. Run the console check below. `available` means Gemini Nano is ready.

You can also start the download yourself from the DevTools Console on the app page:

```js
const session = await LanguageModel.create({
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
  monitor(m) {
    m.addEventListener("downloadprogress", (e) => console.log(`Downloaded ${Math.round(e.loaded * 100)}%`));
  }
});
session.destroy();
```

If it rejects with `NotAllowedError`, click once on the page (Chrome needs a user gesture) and run it again.

**The first on-device answer can be slow on some hardware.** After a download or a browser restart, Chrome has to load the model into memory before the first answer. On a laptop with an RTX 4050 we measured roughly 2 to 10 minutes for that first load, then about 0.4 s to the first token. HybridShield never waits for it: while Nano loads, requests are answered immediately by the fallback (cloud with consent, otherwise the local rule engine), and the app switches to on-device AI as soon as the model is ready. Chrome may unload the model after a period without use (community reports mention about 6 minutes), so the app sends a tiny keep-alive prompt every 3 minutes while idle (set `NANO_KEEPALIVE_MS = 0` in `app.js` to turn it off). In the console, `hsNanoReport()` lists the recorded load times and `hsNanoBench()` prints a step-by-step timing.

**Other browsers.** Gemini Nano is a Chrome feature. Brave, Edge and other Chromium-based browsers may not offer it, and then HybridShield uses the fallback (cloud with consent, otherwise the local rule engine). Brave Shields and ad blockers can also block Firebase requests (`net::ERR_BLOCKED_BY_CLIENT` in the console): use Chrome, or turn Shields off for the site.

**Older Chrome versions (before 148).** The Prompt API is behind flags: open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` (the flag named in the Firebase AI Logic hybrid docs), set it to *Enabled*, and relaunch Chrome. Some versions also list a separate **Prompt API** flag (`#prompt-api`): enable it if it is present. Flag names differ between Chrome versions, so updating Chrome is the more reliable fix.

### Check that Gemini Nano is ready

Open DevTools on the app page (Console tab) in a regular Chrome window and run:

```js
const o = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }]
};
console.log("availability:", await LanguageModel.availability(o));
```

| Result | Meaning | What to do |
|---|---|---|
| `available` | Gemini Nano is installed and ready. The app will serve results on-device (`served: on-device`). | Nothing. Run the demo. |
| `downloadable` | The model is supported but not downloaded yet. | Click **Run Guided Demo** (the app starts the download from a user click) and wait for it to finish, or check `chrome://on-device-internals`. |
| `downloading` | The model is being downloaded. | Wait, then run the check again. |
| `unavailable` | Chrome does not offer Nano here: unsupported OS or hardware, not enough free storage, the window is Incognito/Private, or (Chrome older than 148) the flags are off. | Check the requirements above, update Chrome, use a regular window, or continue without Nano (cloud fallback with consent, or the local rule engine). |

If `LanguageModel` is not defined, your Chrome is older than 148 (update it, or use the flags above) or this is not a regular Chrome Desktop window.

## Run it locally

No build step and no `npm install`: the Firebase SDK, Tailwind and fonts are already in `./vendor`.

```bash
git clone https://github.com/zainabyhya/hybrid-shield-soc.git
cd hybrid-shield-soc

# any static server works; use port 3000 or 5000
npx serve . -l 3000
# or: python -m http.server 3000
```

Then open **http://localhost:3000** in Chrome Desktop.

- Serve it over `http://localhost`. Opening `index.html` directly (`file://`) does not work, because the app uses ES modules and a service worker.
- Use port **3000** or **5000** (allowed for the project's Firebase API key).
- A fresh clone has no `debug-token.js`, so App Check runs with reCAPTCHA. The project is set to `RECAPTCHA_PROVIDER = "enterprise"`, and the health bar shows `App Check: reCAPTCHA Enterprise` and then confirms the token.
- **Works with no internet at all.** Everything the page needs is in `./vendor`, so a local clone starts and analyzes logs offline. Only the one-time Gemini Nano model download needs a connection (see [Install Gemini Nano in Chrome](#install-gemini-nano-in-chrome)). Cloud features, sign-in and Firestore sync need a connection.
- Install Gemini Nano as described above. Without it the app still runs (cloud fallback with consent, or the local rule engine).
- To use your own Firebase project, replace `firebaseConfig` and `RECAPTCHA_SITE_KEY` in `firebase-config.js` and follow the Deployment guide.

## Tech stack

| Layer | Technology |
|---|---|
| AI | Firebase AI Logic (hybrid inference), Gemini Nano via the Chrome Prompt API, Gemini cloud models |
| Security | Firebase App Check (reCAPTCHA; key type set by `RECAPTCHA_PROVIDER` in `firebase-config.js`), Anonymous Authentication, Firestore security rules |
| Data and config | Cloud Firestore (persistent local cache), Remote Config |
| Frontend | Vanilla JavaScript (ES modules), Tailwind CSS, service worker |
| SDK | Firebase JS SDK 12.19.0, self-hosted in `./vendor` |

## Test matrix

| Scenario | Expected result |
|---|---|
| Nano available, consent off | Badge `ONLY_ON_DEVICE`, no AI Logic request in Network, `served: on-device` |
| Nano available, consent on | Badge `PREFER_ON_DEVICE`, still `served: on-device` |
| No Nano (e.g. Incognito), consent on | `served: cloud`, request visible in Network |
| No Nano, consent off | `Local Rule Engine (no AI)`, no AI Logic request |
| Cloud model returns 429 | Retries the next model in the chain, then the local rule engine |
| Offline (after one online load) | Nano answers on-device when available, otherwise the local rule engine. Drill 3 uses the local engine |
| Local clone on `localhost`, never online | App loads from `./vendor`. Nano installed: on-device answers. Otherwise the local rule engine |
| Drill 3 (fleet report) | `ONLY_IN_CLOUD`, anonymized counts only |
| Drill 2 on Wi-Fi/KRACK-style output | Validator replaces the output and logs a warning |

## Transparency by design

HybridShield is explicit about how it behaves, so you always know what produced a result:

- **Every result is labeled** with its engine and source: on-device, cloud, or *Local Rule Engine (no AI)*. The rule engine is deterministic and is never presented as an AI result.
- **Gemini Nano availability:** requires Chrome Desktop with the Prompt API flags above and the downloaded model. Chrome does not offer it in Incognito/Private windows, and the app falls back as described above.
- **Free-tier quota:** cloud models have a small daily quota on the Spark plan. When it is exhausted the app tries the other models in the chain, then the local rule engine, and says so in the log.
- **Redaction is pattern-based.** It is designed for the identifiers listed above and should be reviewed before any use with real production data.
- **Judging access:** the live demo uses a competition-only App Check debug token (revoked after judging), so it works without setup, including offline. A fresh local clone runs on reCAPTCHA Enterprise. No debug token is committed to the repository.
- **Ledger:** hash chaining is computed client-side. It makes edits visible and is complemented by server-side security rules, which prevent updates and deletes.
- **Languages:** the interface and local playbooks are bilingual (English/Arabic). On-device Gemini Nano output quality depends on the languages Chrome supports; cloud Gemini handles Arabic reports.
- **Status:** hackathon prototype built and tested with sample Windows Security logs on Chrome 157 and 158 (Desktop).

<details>
<summary><strong>Deployment guide</strong></summary>

1. **App Check** (required for Firebase AI Logic).
   - Create a reCAPTCHA website key, register it under Firebase Console > App Check, and set the **site key** in `RECAPTCHA_SITE_KEY` and the matching key type in `RECAPTCHA_PROVIDER` (`firebase-config.js`): `"enterprise"` for a key registered under the Fraud Defense (reCAPTCHA Enterprise) provider (the current setting), `"v3"` for a classic reCAPTCHA v3 key registered under the classic reCAPTCHA provider. A mismatch makes every App Check token, and therefore every AI Logic call, fail. Add your `*.web.app` / `*.firebaseapp.com` domains (and `localhost` for local testing) to the key's allowed domains.
   - Optional for local dev and judging: copy `debug-token.example.js` to `debug-token.js` (git-ignored), use your own UUID (`crypto.randomUUID()`), and register it under App Check > Apps > Manage debug tokens. It is never committed (`.gitignore`). The live demo is deployed from the maintainer's machine with a competition-only token that is revoked after judging. If a debug token was ever committed, delete it in the Console and create a new one.
2. **Enable:** Anonymous Auth, Firestore, Remote Config, AI Logic (Gemini Developer API).
3. **Remote Config:** publish `cloud_model_name` (the primary cloud model, e.g. `gemini-3.5-flash-lite`; see the [models list](https://firebase.google.com/docs/ai-logic/models)), `enable_cloud_routing`, `pre_filter_benign_event`, `soc_system_prompt`. If a model is rejected or rate-limited (e.g. 429) it is skipped for a while (one minute for per-minute limits, 30 minutes for a daily quota) and the app tries the next one in the chain (at most three models): the Remote Config model, then `gemini-3.8-flash`, then `gemini-3.1-flash-lite`, and finally the local rule engine. Gemini 2.5 models are deprecated (shut down on the Agent Platform API in Oct 2026, rerouted to newer models on the Gemini Developer API from Dec 1, 2026), so any published `gemini-2.5-*` value must be updated.
4. **Deploy:** `firebase deploy --only firestore:rules,firestore:indexes,hosting`. Wait until the composite index shows "Enabled" in Console > Firestore > Indexes. Rules require `prevHash`; older incident documents show as `legacy` in the Chain column.
5. **Billing:** stay on the free Spark plan. Do not link a billing account.
6. **SDK:** the Firebase SDK is pinned to 12.19.0 and self-hosted. Regenerate it with `node setup-offline.mjs`.
7. **API key:** restrict the Firebase API key by HTTP referrer in Google Cloud Console (your hosting domains, plus `localhost` ports for local testing).
8. **Debug tokens:** a debug token served from Hosting is public, so use a competition-only token. **After judging**, delete `debug-token.js`, run `firebase deploy --only hosting`, and remove the token from Console > App Check > Manage debug tokens (also remove any token that was ever shown in a public log). Also remove `localhost` and `127.0.0.1` from the reCAPTCHA key's allowed domains (Firebase advises against `localhost` on a production key).

</details>

## Project structure

```
index.html              UI shell
app.js                  Routing, privacy guard, validation, playbooks, ledger
firebase-config.js      Firebase init, App Check, hybrid model factory
sw.js                   Offline service worker
firestore.rules         Schema-validated, per-analyst security rules
firestore.indexes.json  Composite index for incident queries
LICENSE                 Apache License 2.0
setup-offline.mjs       Regenerates ./vendor (self-hosted SDK, Tailwind, fonts)
vendor/                 Self-hosted Firebase SDK, Tailwind, fonts
docs/                   Screenshots
```

## License

Apache License 2.0. See [LICENSE](LICENSE).
