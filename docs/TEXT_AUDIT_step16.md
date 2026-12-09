# Domino Text Audit (Step 16c)

AI-on privacy bar sentence: `AI mode is on: the app name you type, the attack type, up to 4 exposed app names, up to 2 suggested step names, the catalogue of app IDs, summary counts and your language choice are sent to Google Gemini.`

Graph scroll hint: `Scroll sideways to see all steps`

## Quick demo — `sim_swap`

- **Attack row summary:** 10/10 exposedTaken over 8·PIN barrier 2
- **Headline:** 10 of these 10 accounts exposed
- **Chips:** Partly checked | Exposed 8 | PIN is the last barrier 2 | Not reached 0
- **In plain words:** In plain words In this model, someone moves your phone number to a SIM they control, so your login codes go to them. 10 of these 10 accounts are exposed in this model, including Primary Email (Gmail), WhatsApp, Instagram and 7 more. In this model, turning on an extra sign-in step on your primary email and two-step verification on WhatsApp would close some of these paths and leave fewer accounts exposed. Open emergency card A teaching model, not a score of how likely an attack is.
- **Explainer:** In a telecom SIM swap, someone obtains a duplicate SIM card from the operator to intercept incoming SMS codes. 10 of these 10 accounts are exposed in this model, including Primary Email (Gmail), WhatsApp, Instagram and 7 more. The attacker can get past the first sign-in step. Payments still need your UPI PIN, but a forgotten PIN can be reset with a code plus your debit-card or Aadhaar details, so this is a barrier, not a guarantee. In this model, turning on an extra sign-in step on your primary email and two-step verification on WhatsApp would close some of these paths and leave fewer accounts exposed.
- **Bundles:** -7 accounts + Apply Strong 2FA Everywhere 10 → 3 exposed (7 fixes)
- **Top N steps:** Top 3 steps to take first | Primary Email (Gmail) | Primary Email (Gmail): Passkey, authenticator app or phone prompt | WhatsApp | WhatsApp: Two-step verification PIN | Facebook | Facebook: A second step that is not a text-message code, if the app offers it (for example an authenticator app or a passkey)
- **Emergency card step titles (12 steps):** Your phone number (SIM) | Report unauthorized transfer | PhonePe | Google Pay | Primary Email (Gmail) | WhatsApp | Telegram | LinkedIn | Amazon India | Instagram | Facebook | Netflix

## Quick demo — `phone_stolen`

- **Attack row summary:** 10/10 exposedTaken over 8·PIN barrier 2
- **Headline:** 10 of these 10 accounts exposed
- **Chips:** Partly checked | Exposed 8 | PIN is the last barrier 2 | Not reached 0
- **In plain words:** In plain words In this model, someone steals your phone and tries to sign in to your accounts from it. 10 of these 10 accounts are exposed in this model, including Primary Email (Gmail), WhatsApp, Instagram and 7 more. In this model, a screen lock on the phone and a SIM PIN would close some of these paths and leave fewer accounts exposed. Open emergency card A teaching model, not a score of how likely an attack is.
- **Explainer:** When a physical smartphone is stolen, the device and SIM card are in someone else's hands. 10 of these 10 accounts are exposed in this model, including Primary Email (Gmail), WhatsApp, Instagram and 7 more. The attacker can get past the first sign-in step. Payments still need your UPI PIN, but a forgotten PIN can be reset with a code plus your debit-card or Aadhaar details, so this is a barrier, not a guarantee. In this model, a screen lock on the phone and a SIM PIN would close some of these paths and leave fewer accounts exposed.
- **Bundles:** -10 accounts + Apply Phone Theft Basics 10 → 0 exposed (2 fixes)
- **Top N steps:** Top 2 steps to take first | Screen lock (fingerprint, face, or PIN) | SIM card PIN lock (blocks SIM swap into another phone)
- **Emergency card step titles (13 steps):** Your phone number (SIM) | Report unauthorized transfer | PhonePe | Google Pay | Stolen Smartphone (Hardware) | Primary Email (Gmail) | WhatsApp | Telegram | LinkedIn | Amazon India | Instagram | Facebook | Netflix

## Quick demo — `email_hacked`

- **Attack row summary:** 7/10 exposedTaken over 6·PIN barrier 1
- **Headline:** 7 of these 10 accounts exposed
- **Chips:** Partly checked | Exposed 6 | PIN is the last barrier 1 | Not reached 3
- **In plain words:** In plain words In this model, someone gets into your main email account. 7 of these 10 accounts are exposed in this model, including Primary Email (Gmail), Instagram, Facebook and 4 more. In this model, a separate recovery email for Facebook and Instagram would close some of these paths and leave fewer accounts exposed. Open emergency card A teaching model, not a score of how likely an attack is.
- **Explainer:** When a primary email inbox is breached, it can be used to reset connected online services. 7 of these 10 accounts are exposed in this model, including Primary Email (Gmail), Instagram, Facebook and 4 more. Payments still need your UPI PIN, so this is a barrier, not a guarantee. In this model, a separate recovery email for Facebook and Instagram would close some of these paths and leave fewer accounts exposed.
- **Bundles:** -5 accounts + Apply Separate Recovery Email Everywhere 7 → 2 exposed (6 fixes)
- **Top N steps:** Top 3 steps to take first | Facebook | Facebook: Separate recovery email (not your primary inbox) | Instagram | Instagram: Separate recovery email (not your primary inbox) | Amazon India | Amazon India: Separate recovery email (not your primary inbox)
- **Emergency card step titles (8 steps):** Primary Email (Gmail) | Report unauthorized transfer | Google Pay | LinkedIn | Amazon India | Instagram | Facebook | Netflix

## Quick demo — `password_leaked`

- **Attack row summary:** 4/10 exposedTaken over 4·PIN barrier 0 | Facebook leaked, reused on 3 apps
- **Headline:** 4 of these 10 accounts exposed
- **Chips:** Partly checked | Exposed 4 | PIN is the last barrier 0 | Not reached 6
- **In plain words:** In plain words In this model, your Facebook password leaks, and the same password was also used on 3 other apps. 4 of these 10 accounts are exposed in this model, including Facebook, Instagram, Amazon India and 1 more. In this model, using a different password for each important account would leave fewer accounts exposed. Open emergency card A teaching model, not a score of how likely an attack is.
- **Explainer:** When credentials leak from a breached service, automated tools test that same password across other popular apps. 4 of these 10 accounts are exposed in this model, including Facebook, Instagram, Amazon India and 1 more. Any service sharing the identical password can be entered without any recovery bypass. In this model, using a different password for each important account would leave fewer accounts exposed.
- **Bundles:** -2 accounts + Apply Strong 2FA Everywhere 4 → 2 exposed (7 fixes) | -2 accounts + Apply Unique Passwords Everywhere 4 → 2 exposed (3 fixes)
- **Top N steps:** Top 2 steps to take first | Amazon India | Amazon India: Unique password (not reused anywhere else) | LinkedIn | LinkedIn: Unique password (not reused anywhere else)
- **Emergency card step titles (4 steps):** Facebook | LinkedIn | Amazon India | Instagram
