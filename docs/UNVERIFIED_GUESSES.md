# Unverified Model Guesses (Step 4 Teacher Services)

All entries below have `verified: false` and `sourceNote: ""` in `src/data/services.json`. Conservative options were chosen where recovery mechanisms or independent security toggles vary by school workspace configuration or app version:

- `google_classroom`: Guessed Google Account SSO (`other_account:primary_email`), logged in on phone (`true`), and conservative `supportedProtections: []` (relies on Primary Email 2FA rather than an independent app toggle).
- `google_meet`: Guessed Google Account SSO (`other_account:primary_email`), logged in on phone (`true`), and conservative `supportedProtections: []` (relies on Primary Email 2FA rather than an independent app toggle).
- `zoom`: Guessed reset via `email_link` and `other_account:primary_email`, logged in on phone (`true`), and conservative `supportedProtections: []` (assuming separate app-level 2FA or separate recovery email is unavailable or bypassed by Google SSO).
- `school_portal`: Generic school ERP/attendance app; guessed `phone_otp` and `email_link` resets, logged in on phone (`true`), and conservative `supportedProtections: []` (assuming typical school ERP portals lack user-configurable non-SMS 2FA or separate recovery email).
- `diksha`: Guessed `phone_otp`, `email_link`, and `other_account:primary_email` sign-in/recovery paths, logged in on phone (`true`), and conservative `supportedProtections: []` (assuming no verified-available non-SMS 2FA toggle).
- `microsoft_teams`: Guessed `other_account:microsoft_account` and `email_link`, logged in on phone (`true`), and conservative `supportedProtections: []` (assuming personal/teacher Teams relies primarily on the linked Microsoft account's security settings).
- `digilocker`: DigiLocker: a security PIN may be resettable by OTP, so strong_2fa on DigiLocker may overstate protection. Not verified.

## Password Sign-In Assumptions (Step 15e / 15e-b)

- **Treated as no-password sign-in (model estimate, not verified):**
  - `whatsapp`, `telegram`, `phonepe`, `google_pay`, `paytm`: sign in with a code, PIN, or biometric, not a password.
  - `digilocker`, `maadhaar`, `bank_mobile_app`: sign in with a PIN/MPIN plus a code, not a password; banks vary by bank.
- **Treated as password sign-in (`usesPassword` omitted / `true`, unchecked):**
  - `net_banking`, `irctc`, `epfo`, `swiggy`, `zomato`, `ola_uber`, `flipkart`, `diksha`, `school_portal`.
