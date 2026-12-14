# Domino

Domino is an interactive **teaching model** showing how one weak link (a SIM swap, stolen phone, breached email, or leaked password) can cascade across connected apps and accounts.

## What Domino is and is not

- **Teaching model only:** Domino models how account recovery links connect in a sample graph of apps.
- **In offline mode nothing leaves your device.** AI mode is off by default; if you turn it on, AI mode is on: the app name you type, the attack type, up to 4 exposed app names, up to 2 suggested step names, the catalogue of app IDs, summary counts and your language choice are sent to Google Gemini. No passwords or personal data are ever typed into Domino.
- **Numbers are not risk scores:** Counts such as "X of Y accounts exposed" show how many of your chosen apps this model says could be reached after one weak link falls—they are not probabilities or a verdict that your accounts are "safe" or "at risk".
- **8 apps without password sign-in:** `whatsapp`, `telegram`, `phonepe`, `google_pay`, `paytm`, `digilocker`, `maadhaar`, and `bank_mobile_app` are marked `usesPassword: false` and are excluded from the `Leaked password` attack.
- **Plain-words summary & readable sizing:** An always-visible `"In plain words"` block summarizes each active attack, and all visible text renders at `>= 14px` (except `VerificationBadge` badges, the `"-N accounts"` pill, and the `"High priority"` pill).

## How to run

```bash
npm install
npm test
npm run demo
npm run demo:offline
```

- `npm test` — runs the Vitest suite (36 test files, 148 tests).
- `npm run build` — runs `tsc && vite build` to produce `dist/`.
- `npm run demo` — serves the built app and local API proxy on `http://localhost:3001` and opens the browser.
- `npm run demo:offline` — runs the same local server with AI disabled (`--offline`), making zero external network requests.

## Node.js version

- **Tested on Node v24.14.1 only.** If the server fails with a message about `.ts` files, install a newer Node.

## Optional Gemini AI setup

AI mode is optional. Built-in templates work offline without a key.

1. Copy `.env.example` to `.env` (never commit `.env` and never paste API keys into chat or logs).
2. Set `GEMINI_API_KEY=` (with no quotes or extra spaces) and `GEMINI_MODEL=gemini-2.5-flash` (or another supported model ID).
3. Run the diagnostic script before starting the server:
   ```bash
   npm run check:ai
   ```
   `check:ai` sends the key only in the `x-goog-api-key` header (never in the URL), lists available `generateContent` models, runs one tiny `generateContent` check, and prints a plain-English diagnosis without ever printing the key.

## Optional email breach check (XposedOrNot)

The email you type is sent to XposedOrNot through this server. This server does not store it.

- Run `npm run demo:offline` for offline demos; offline mode hides the email breach check and sends zero external requests.
- When running online with the local server (`node server/index.js`), selecting `Breached email` or clicking `Check my own email` lets you check an address via XposedOrNot without an API key (rate-limited to 5 per 10 minutes per IP, 20 per hour, and 80 per day). Never log or commit typed addresses.

## Translation review (`hi` and `mr`)

- The UI is English-only by default unless `VITE_SHOW_TRANSLATIONS=true` is set.
- All Hindi (`hi`) and Marathi (`mr`) strings used in the plain-language explainer and protection labels are exported from `src/engine/explainerTemplates.ts` into `docs/translation_review.csv` (UTF-8 with BOM for Excel) using:
  ```bash
  node scripts/export-translation-csv.mjs
  ```
- Reviewer instructions are in `docs/translation_review_README.md`.
- Review status is tracked in `src/data/translationReview.json`. Until a native speaker's `reviewedBy` name and `reviewedOn` date are both filled in there, the UI displays: `"This translation has not been reviewed by a native speaker yet."`

## Known limits

- **Verification coverage:** Only **8 of 32** service entries in `src/data/verification.json` are marked `"partly checked"` and **none** are `"Checked"`; the remaining rules are model estimates.
- **Live AI replies:** AI features had not been tested against a live Google reply as of 28 Nov 2026.
- **Behavioural impact:** There is **no evidence yet** that using Domino changes real-world user behaviour.

## Online demo

- **Build command:** `npm run build`
- **Output folder:** `dist`
- **Environment variables:** None required. AI mode is off in the static online demo because no backend proxy is hosted, and all graph, cascade, emergency card, share image, and personal result features run offline in the browser.
- **Security:** Never upload `.env` or put any API key in frontend environment variables or static hosting settings.
