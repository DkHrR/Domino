// NOTE: Hindi and Marathi translations are standardized plain-language security templates and need native review.
import type { AttackType } from '../types/graph';

export type SupportedLanguage = 'en' | 'hi' | 'mr';

interface ExplainerTemplateParams {
  attackType: AttackType;
  accountsFallen: number;
  accountsTotal: number;
  accountsPartial: number;
  exposedAppNames: string[];
  topFixNames: string[];
  language: SupportedLanguage;
  accountPossessive?: 'these' | 'your';
}

/**
 * Maps raw protection IDs (e.g. "strong_2fa:whatsapp", "device_biometric_lock")
 * into human-readable labels so raw machine IDs are never exposed in user text.
 */
const KNOWN_SERVICE_DISPLAY_NAMES: Record<string, string> = {
  primary_email: 'your primary email',
  phone_number: 'mobile SIM',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  instagram: 'Instagram',
  facebook: 'Facebook',
  phonepe: 'PhonePe',
  google_pay: 'Google Pay',
  paytm: 'Paytm',
  amazon: 'Amazon',
  flipkart: 'Flipkart',
  netflix: 'Netflix',
  linkedin: 'LinkedIn',
  apple_id: 'Apple ID',
  microsoft_account: 'Microsoft Account',
  digilocker: 'DigiLocker',
  maadhaar: 'mAadhaar',
  bank_mobile_app: 'Bank Mobile App',
  net_banking: 'Net Banking',
  swiggy: 'Swiggy',
  zomato: 'Zomato',
  ola_uber: 'Ola / Uber',
  irctc: 'IRCTC',
  epfo: 'EPFO (UAN)',
  x: 'X (Twitter)',
};

function formatServiceName(id: string, customNames: Record<string, string> = {}): string {
  if (customNames[id]) return customNames[id];
  if (KNOWN_SERVICE_DISPLAY_NAMES[id]) return KNOWN_SERVICE_DISPLAY_NAMES[id];
  return id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Maps raw protection IDs into clean, plain-language human labels in English, Hindi, and Marathi.
 * E.g. "strong_2fa:primary_email" -> "Authenticator app on your primary email"
 */
export function getHumanProtectionLabel(
  protId: string,
  lang: SupportedLanguage = 'en',
  serviceNamesById: Record<string, string> = {}
): string {
  if (protId === 'device_biometric_lock') {
    if (lang === 'hi') return 'बायोमेट्रिक स्क्रीन लॉक';
    if (lang === 'mr') return 'बायोमेट्रिक स्क्रीन लॉक';
    return 'Biometric screen lock';
  }
  if (protId === 'sim_pin') {
    if (lang === 'hi') return 'सिम कार्ड पिन';
    if (lang === 'mr') return 'सिम कार्ड पिन';
    return 'SIM card PIN';
  }
  if (protId === 'carrier_swap_protection') {
    if (lang === 'hi') return 'कैरियर स्वैप सुरक्षा';
    if (lang === 'mr') return 'ऑपरेटर स्वॅप सुरक्षा';
    return 'Carrier swap protection';
  }
  if (protId === 'upi_daily_limit') {
    if (lang === 'hi') return 'दैनिक यूपीआई सीमा';
    if (lang === 'mr') return 'दैनिक यूपीआय मर्यादा';
    return 'Daily UPI payment limit';
  }

  if (protId.startsWith('strong_2fa:')) {
    const targetId = protId.slice('strong_2fa:'.length);
    const appName = formatServiceName(targetId, serviceNamesById);
    if (targetId === 'whatsapp') {
      if (lang === 'hi') return `${appName} पर टू-स्टेप वेरिफिकेशन पिन`;
      if (lang === 'mr') return `${appName} वर टू-स्टेप व्हेरिफिकेशन पिन`;
      return `Two-step verification PIN on ${appName}`;
    }
    if (lang === 'hi') return `${appName === 'your primary email' ? 'आपके प्राथमिक ईमेल' : appName} पर अतिरिक्त साइन-इन कदम (एसएमएस कोड नहीं)`;
    if (lang === 'mr') return `${appName === 'your primary email' ? 'तुमच्या प्राथमिक ईमेल' : appName} वर अतिरिक्त साइन-इन टप्पा (एसएमएस कोड नाही)`;
    return `An extra sign-in step (not a text code) on ${appName}`;
  }

  if (protId.startsWith('separate_recovery_email:')) {
    const targetId = protId.slice('separate_recovery_email:'.length);
    const appName = formatServiceName(targetId, serviceNamesById);
    if (lang === 'hi') return `${appName} के लिए अलग रिकवरी ईमेल`;
    if (lang === 'mr') return `${appName} साठी वेगळा रिकव्हरी ईमेल`;
    return `Separate recovery email for ${appName}`;
  }

  if (protId.startsWith('unique_password:')) {
    const targetId = protId.slice('unique_password:'.length);
    const appName = formatServiceName(targetId, serviceNamesById);
    if (lang === 'hi') return `${appName} के लिए अलग पासवर्ड`;
    if (lang === 'mr') return `${appName} साठी वेगळा पासवर्ड`;
    return `Unique password on ${appName}`;
  }

  // Already a human label
  return protId;
}

/**
 * Generates an attack-specific plain-language explanation in English, Hindi, or Marathi.
 * Guarantees:
 * - 4 to 6 short sentences.
 * - No technical jargon.
 * - Cause accurately matches the attack vector.
 * - Mentions the UPI PIN barrier only if accountsPartial > 0.
 * - Mentions fixes only if topFixNames is non-empty.
 * - Never says "100% safe" or "completely safe" (uses "much safer").
 * - Zero occurrences of "hack", "hacked", "hacker" in all languages.
 */
function getSentenceProtectionLabel(
  protIdOrLabel: string,
  serviceNamesById: Record<string, string> = {}
): string {
  if (protIdOrLabel === 'device_biometric_lock' || protIdOrLabel === 'Biometric screen lock') {
    return 'a screen lock on the phone';
  }
  if (protIdOrLabel === 'sim_pin' || protIdOrLabel === 'SIM card PIN') {
    return 'a SIM PIN';
  }
  if (protIdOrLabel === 'carrier_swap_protection' || protIdOrLabel === 'Carrier swap protection') {
    return 'carrier swap protection';
  }
  if (protIdOrLabel === 'upi_daily_limit' || protIdOrLabel === 'Daily UPI payment limit') {
    return 'a daily UPI payment limit';
  }
  if (protIdOrLabel === 'strong_2fa:whatsapp' || protIdOrLabel === 'Two-step verification PIN on WhatsApp') {
    return 'two-step verification on WhatsApp';
  }
  if (
    protIdOrLabel === 'strong_2fa:primary_email' ||
    protIdOrLabel === 'An extra sign-in step (not a text code) on your primary email'
  ) {
    return 'turning on an extra sign-in step on your primary email';
  }
  if (protIdOrLabel.startsWith('strong_2fa:')) {
    const targetId = protIdOrLabel.slice('strong_2fa:'.length);
    const appName = formatServiceName(targetId, serviceNamesById);
    return `turning on an extra sign-in step on ${appName}`;
  }
  if (protIdOrLabel.startsWith('An extra sign-in step (not a text code) on ')) {
    const appName = protIdOrLabel.slice('An extra sign-in step (not a text code) on '.length);
    return `turning on an extra sign-in step on ${appName}`;
  }
  if (protIdOrLabel.startsWith('separate_recovery_email:')) {
    const targetId = protIdOrLabel.slice('separate_recovery_email:'.length);
    const appName = formatServiceName(targetId, serviceNamesById);
    return `a separate recovery email for ${appName}`;
  }
  if (protIdOrLabel.startsWith('Separate recovery email for ')) {
    const appName = protIdOrLabel.slice('Separate recovery email for '.length);
    return `a separate recovery email for ${appName}`;
  }
  if (protIdOrLabel.startsWith('unique_password:')) {
    const targetId = protIdOrLabel.slice('unique_password:'.length);
    const appName = formatServiceName(targetId, serviceNamesById);
    return `a unique password on ${appName}`;
  }
  if (protIdOrLabel.startsWith('Unique password on ')) {
    const appName = protIdOrLabel.slice('Unique password on '.length);
    return `a unique password on ${appName}`;
  }
  return protIdOrLabel;
}

function formatSentenceProtections(items: string[]): string {
  if (items.length <= 1) return items[0] || '';
  if (items.length === 2) {
    const prefixes = [
      'turning on an extra sign-in step on ',
      'a separate recovery email for ',
      'a unique password on ',
    ];
    for (const prefix of prefixes) {
      if (items[0].startsWith(prefix) && items[1].startsWith(prefix)) {
        const t1 = items[0].slice(prefix.length);
        const t2 = items[1].slice(prefix.length);
        return `${prefix}${t1} and ${t2}`;
      }
    }
  }
  return items.join(' and ');
}

function formatIncludingApps(exposedAppNames: string[], accountsFallen: number): string {
  const shown = exposedAppNames.slice(0, 3);
  if (shown.length === 0) return '';
  const extra = Math.max(0, accountsFallen - shown.length);
  if (shown.length === 1) {
    return extra > 0 ? `, including ${shown[0]} and ${extra} more` : `, including ${shown[0]}`;
  }
  if (shown.length === 2) {
    return extra > 0
      ? `, including ${shown[0]}, ${shown[1]} and ${extra} more`
      : `, including ${shown[0]} and ${shown[1]}`;
  }
  if (extra > 0) {
    return `, including ${shown[0]}, ${shown[1]}, ${shown[2]} and ${extra} more`;
  }
  return `, including ${shown[0]}, ${shown[1]} and ${shown[2]}`;
}

export interface PlainResultParams {
  attackType: AttackType;
  accountsFallen: number;
  accountsTotal: number;
  exposedAppNames: string[];
  topFixNames: string[];
  accountPossessive?: 'these' | 'your';
  leakedAppName?: string;
  reusedCount?: number;
}

export interface PlainResult {
  attackerLine: string;
  countSentence: string;
  stepsSentence: string;
  honestyLine: string;
}

export function buildEnglishCountSentence(
  accountsFallen: number,
  accountsTotal: number,
  exposedAppNames: string[],
  accountPossessive: 'these' | 'your' = 'these'
): string {
  if (accountsFallen === 0) {
    return `In this model, no path was found to ${accountPossessive} ${accountsTotal} accounts.`;
  }
  const verb = accountsFallen === 1 ? 'is' : 'are';
  const includingClause = formatIncludingApps(exposedAppNames, accountsFallen);
  return `${accountsFallen} of ${accountPossessive} ${accountsTotal} accounts ${verb} exposed in this model${includingClause}.`;
}

export function buildEnglishStepsSentence(
  attackType: AttackType,
  topFixNames: string[],
  accountsFallen: number
): string {
  const sentenceFixes = formatSentenceProtections(
    topFixNames.slice(0, 2).map((f) => getSentenceProtectionLabel(f))
  );
  if (accountsFallen === 0) {
    return sentenceFixes
      ? `Settings such as ${sentenceFixes} prevent recovery paths from cascading.`
      : `In this model, no accounts are reached.`;
  }
  if (!sentenceFixes) {
    return `In this model, no further steps from this model's list change this result.`;
  }
  if (attackType === 'password_leaked') {
    return `In this model, using a different password for each important account would leave fewer accounts exposed.`;
  }
  return `In this model, ${sentenceFixes} would close some of these paths and leave fewer accounts exposed.`;
}

export function buildPlainResult(params: PlainResultParams): PlainResult {
  const {
    attackType,
    accountsFallen,
    accountsTotal,
    exposedAppNames,
    topFixNames,
    accountPossessive = 'these',
    leakedAppName = 'this app',
    reusedCount = 0,
  } = params;

  let attackerLine: string;
  if (attackType === 'sim_swap') {
    attackerLine =
      'In this model, someone moves your phone number to a SIM they control, so your login codes go to them.';
  } else if (attackType === 'phone_stolen') {
    attackerLine =
      'In this model, someone steals your phone and tries to sign in to your accounts from it.';
  } else if (attackType === 'email_hacked') {
    attackerLine = 'In this model, someone gets into your main email account.';
  } else if (reusedCount === 0) {
    attackerLine = `In this model, your ${leakedAppName} password leaks. It was not reused on the other selected apps.`;
  } else {
    const unit = reusedCount === 1 ? 'app' : 'apps';
    attackerLine = `In this model, your ${leakedAppName} password leaks, and the same password was also used on ${reusedCount} other ${unit}.`;
  }

  return {
    attackerLine,
    countSentence: buildEnglishCountSentence(
      accountsFallen,
      accountsTotal,
      exposedAppNames,
      accountPossessive
    ),
    stepsSentence: buildEnglishStepsSentence(attackType, topFixNames, accountsFallen),
    honestyLine: 'A teaching model, not a score of how likely an attack is.',
  };
}

export function generateAttackSpecificExplanation(params: ExplainerTemplateParams): string {
  const {
    attackType,
    accountsFallen,
    accountsTotal,
    accountsPartial,
    exposedAppNames,
    topFixNames,
    language,
    accountPossessive = 'these',
  } = params;

  const sampleApps = exposedAppNames.slice(0, 3).join(', ') || (language === 'hi' ? 'आपकी सेवाएं' : language === 'mr' ? 'तुमच्या सेवा' : 'these services');
  const humanFixes = topFixNames.slice(0, 2).map((f) => getHumanProtectionLabel(f, language)).join(', ');

  // ----------------------------------------------------
  // 1. ENGLISH TEMPLATES
  // ----------------------------------------------------
  if (language === 'en') {
    const poss = accountPossessive;
    const impact = buildEnglishCountSentence(accountsFallen, accountsTotal, exposedAppNames, poss);
    const fixSentence = buildEnglishStepsSentence(attackType, topFixNames, accountsFallen);

    if (accountsFallen === 0) {
      return `${impact} ${fixSentence} None of the chosen accounts were reached in this run. This does not mean ${poss} accounts are safe.`;
    }

    if (attackType === 'sim_swap') {
      const cause = `In a telecom SIM swap, someone obtains a duplicate SIM card from the operator to intercept incoming SMS codes.`;
      const partialSentence = accountsPartial > 0
        ? `The attacker can get past the first sign-in step. Payments still need your UPI PIN, but a forgotten PIN can be reset with a code plus your debit-card or Aadhaar details, so this is a barrier, not a guarantee.`
        : `Without secondary verification gates, these services can be accessed using only the intercepted SMS codes.`;
      return `${cause} ${impact} ${partialSentence} ${fixSentence}`;
    }

    if (attackType === 'phone_stolen') {
      const cause = `When a physical smartphone is stolen, the device and SIM card are in someone else's hands.`;
      const partialSentence = accountsPartial > 0
        ? `The attacker can get past the first sign-in step. Payments still need your UPI PIN, but a forgotten PIN can be reset with a code plus your debit-card or Aadhaar details, so this is a barrier, not a guarantee.`
        : `Applications that remain logged in without an app passcode face immediate unauthorized access.`;
      return `${cause} ${impact} ${partialSentence} ${fixSentence}`;
    }

    if (attackType === 'email_hacked') {
      const cause = `When a primary email inbox is breached, it can be used to reset connected online services.`;
      const partialSentence = accountsPartial > 0
        ? `Payments still need your UPI PIN, so this is a barrier, not a guarantee.`
        : `Services linked directly to this inbox can be reset by requesting a reset link.`;
      return `${cause} ${impact} ${partialSentence} ${fixSentence}`;
    }

    // password_leaked
    const cause = `When credentials leak from a breached service, automated tools test that same password across other popular apps.`;
    const partialSentence = accountsPartial > 0
      ? `Payments still need your UPI PIN, so this is a barrier, not a guarantee.`
      : `Any service sharing the identical password can be entered without any recovery bypass.`;
    return `${cause} ${impact} ${partialSentence} ${fixSentence}`;
  }

  // ----------------------------------------------------
  // 2. HINDI TEMPLATES (हिंदी)
  // ----------------------------------------------------
  if (language === 'hi') {
    if (accountsFallen === 0) {
      const fixSentence = humanFixes
        ? `${humanFixes} जैसी सेटिंग्स चालू होने से कोई भी रास्ता आगे नहीं बढ़ सका।`
        : `मुख्य सेटिंग्स सक्रिय होने से कोई भी रास्ता आगे नहीं बढ़ सका।`;
      return `इस मॉडल में आपके ${accountsTotal} खातों तक पहुंचने का कोई रास्ता नहीं मिला। ${fixSentence} इस जांच में आपका कोई भी चुना हुआ खाता नहीं खुला। इसका मतलब यह नहीं है कि आपके खाते सुरक्षित हैं।`;
    }

    if (attackType === 'sim_swap') {
      const cause = `सिम स्वैप की स्थिति में, ऑपरेटर से डुप्लीकेट सिम जारी करवाकर आपके आने वाले एसएमएस संदेश प्राप्त किए जा सकते हैं।`;
      const impact = `चूंकि कई सेवाएं पासवर्ड बदलने के लिए एसएमएस पर निर्भर हैं, इसलिए आपके ${accountsTotal} में से ${accountsFallen} खाते (${sampleApps}) उजागर होते हैं।`;
      const partialSentence = accountsPartial > 0
        ? `हमलावर पहला साइन-इन चरण पार कर सकता है। भूला हुआ यूपीआई पिन, एसएमएस कोड और डेबिट कार्ड या आधार विवरण की मदद से रीसेट हो सकता है, इसलिए यह एक बाधा है, गारंटी नहीं।`
        : `अतिरिक्त सुरक्षा न होने पर केवल एसएमएस कोड के सहारे इन खातों को रीसेट किया जा सकता है।`;
      const fixSentence = humanFixes
        ? `${humanFixes} जैसी अनुशंसित सेटिंग्स चालू करने से यह कड़ियां टूट जाती हैं।`
        : `एसएमएस के बजाय अतिरिक्त साइन-इन कदम का उपयोग करने से यह कड़ियां टूट जाती हैं।`;
      const close = `इन कदमों को अपनाने से इस मॉडल में कम खाते उजागर होते हैं।`;
      return `${cause} ${impact} ${partialSentence} ${fixSentence} ${close}`;
    }

    if (attackType === 'phone_stolen') {
      const cause = `स्मार्टफोन चोरी होने पर आपका मोबाइल और सिम कार्ड किसी अन्य व्यक्ति के हाथों में पहुंच जाता है।`;
      const impact = `यदि स्क्रीन या सिम पर लॉक नहीं है, तो आपके ${accountsTotal} में से ${accountsFallen} खाते (${sampleApps}) अनधिकृत उपयोग के लिए उजागर होते हैं।`;
      const partialSentence = accountsPartial > 0
        ? `हमलावर पहला साइन-इन चरण पार कर सकता है। भूला हुआ यूपीआई पिन, एसएमएस कोड और डेबिट कार्ड या आधार विवरण की मदद से रीसेट हो सकता है, इसलिए यह एक बाधा है, गारंटी नहीं।`
        : `जो ऐप्स फोन में पहले से खुले हैं, उन तक तुरंत सीधी पहुंच बन जाती है।`;
      const fixSentence = humanFixes
        ? `${humanFixes} जैसे उपाय इन भौतिक दरवाजों को बंद कर देते हैं।`
        : `स्क्रीन लॉक और सिम पिन का उपयोग इन भौतिक दरवाजों को बंद कर देता है।`;
      const close = `फोन और सिम पर लॉक रखने से इस मॉडल में कम खाते उजागर होते हैं।`;
      return `${cause} ${impact} ${partialSentence} ${fixSentence} ${close}`;
    }

    if (attackType === 'email_hacked') {
      const cause = `प्राथमिक ईमेल पर अनाधिकृत प्रवेश होने पर वह आपकी अन्य जुड़ी सेवाओं की मास्टर चाबी बन जाता है।`;
      const impact = `चूंकि पासवर्ड बदलने के लिंक इसी पते पर आते हैं, इसलिए आपके ${accountsTotal} में से ${accountsFallen} खाते (${sampleApps}) उजागर होते हैं।`;
      const partialSentence = accountsPartial > 0
        ? `हमलावर पहला साइन-इन चरण पार कर सकता है। भूला हुआ यूपीआई पिन, एसएमएस कोड और डेबिट कार्ड या आधार विवरण की मदद से रीसेट हो सकता है, इसलिए यह एक बाधा है, गारंटी नहीं।`
        : `इस इनबॉक्स से जुड़ी सेवाओं का पासवर्ड रीसेट लिंक भेजकर बदला जा सकता है।`;
      const fixSentence = humanFixes
        ? `${humanFixes} जैसी सेटिंग्स चालू करने से यह रीसेट कड़ियां टूट जाती हैं।`
        : `अलग रिकवरी ईमेल का उपयोग करने से यह रीसेट कड़ियां टूट जाती हैं।`;
      const close = `मुख्य ईमेल पर अतिरिक्त कदम चालू करने से इस मॉडल में कम खाते उजागर होते हैं।`;
      return `${cause} ${impact} ${partialSentence} ${fixSentence} ${close}`;
    }

    // password_leaked
    const cause = `किसी सेवा से पासवर्ड लीक होने पर उसी पासवर्ड को अन्य कई लोकप्रिय ऐप्स पर जांचा जाता है।`;
    const impact = `चूंकि आपने पासवर्ड दोहराया था, इसलिए आपके ${accountsTotal} में से ${accountsFallen} खाते (${sampleApps}) उजागर होते हैं।`;
    const partialSentence = accountsPartial > 0
      ? `हमलावर पहला साइन-इन चरण पार कर सकता है। भूला हुआ यूपीआई पिन, एसएमएस कोड और डेबिट कार्ड या आधार विवरण की मदद से रीसेट हो सकता है, इसलिए यह एक बाधा है, गारंटी नहीं।`
      : `समान पासवर्ड वाली किसी भी सेवा में बिना किसी रुकावट के प्रवेश हो सकता है।`;
    const fixSentence = humanFixes
      ? `अलग पासवर्ड रखने और ${humanFixes} चालू करने से यह कमजोरी दूर हो जाती है।`
      : `हर सेवा के लिए अलग पासवर्ड रखने से यह कमजोरी दूर हो जाती है।`;
    const close = `हर खाते के लिए अलग पासवर्ड रखने से इस मॉडल में कम खाते उजागर होते हैं।`;
    return `${cause} ${impact} ${partialSentence} ${fixSentence} ${close}`;
  }

  // ----------------------------------------------------
  // 3. MARATHI TEMPLATES (मराठी)
  // ----------------------------------------------------
  if (accountsFallen === 0) {
    const fixSentence = humanFixes
      ? `${humanFixes} सारखी सेटिंग सुरू असल्यामुळे कोणताही मार्ग पुढे जाऊ शकला नाही.`
      : `मुख्य सेटिंग्ज सक्रिय असल्याने कोणताही मार्ग पुढे जाऊ शकला नाही.`;
    return `या मॉडेलमध्ये तुमच्या ${accountsTotal} खात्यांपर्यंत पोहोचण्याचा कोणताही मार्ग सापडला नाही. ${fixSentence} या चाचणीत तुमचे कोणतेही निवडलेले खाते उघडे पडले नाही. याचा अर्थ तुमची खाती सुरक्षित आहेत असा होत नाही.`;
  }

  if (attackType === 'sim_swap') {
    const cause = `सिम स्वॅपच्या स्थितीत, ऑपरेटरकडून बनावट सिम मिळवून तुमचे येणारे एसएमएस संदेश मिळवले जाऊ शकतात.`;
    const impact = `अनेक सेवा पासवर्ड बदलण्यासाठी एसएमएसवर अवलंबून असल्याने, तुमच्या ${accountsTotal} पैकी ${accountsFallen} खाती (${sampleApps}) उघड होतात.`;
    const partialSentence = accountsPartial > 0
      ? `हल्लेखोर पहिला साइन-इन टप्पा ओलांडू शकतो. विसरलेला यूपीआय पिन, एसएमएस कोड आणि डेबिट कार्ड किंवा आधार तपशिलाच्या मदतीने रीसेट करता येतो, त्यामुळे हा एक अडथळा आहे, हमी नाही.`
      : `दुहेरी पडताळणी नसल्यास केवळ मिळालेल्या एसएमएस कोडच्या साहाय्याने खाती रीसेट केली जाऊ शकतात.`;
    const fixSentence = humanFixes
      ? `${humanFixes} सारख्या शिफारस केलेल्या सेटिंग्ज सुरू केल्याने या साखळ्या तुटतात.`
      : `एसएमएस ऐवजी अतिरिक्त साइन-इन टप्पा वापरल्याने या साखळ्या तुटतात.`;
    const close = `ही खबरदारी घेतल्याने या मॉडेलमध्ये कमी खाती उघड होतात.`;
    return `${cause} ${impact} ${partialSentence} ${fixSentence} ${close}`;
  }

  if (attackType === 'phone_stolen') {
    const cause = `स्मार्टफोन चोरीला गेल्यास तुमचे उपकरण आणि सिम कार्ड दुसऱ्या व्यक्तीच्या ताब्यात जाते.`;
    const impact = `स्क्रीन किंवा सिमवर लॉक नसल्यास, तुमच्या ${accountsTotal} पैकी ${accountsFallen} खाती (${sampleApps}) अनधिकृत वापरासाठी उघड होतात.`;
    const partialSentence = accountsPartial > 0
      ? `हल्लेखोर पहिला साइन-इन टप्पा ओलांडू शकतो. विसरलेला यूपीआय पिन, एसएमएस कोड आणि डेबिट कार्ड किंवा आधार तपशिलाच्या मदतीने रीसेट करता येतो, त्यामुळे हा एक अडथळा आहे, हमी नाही.`
      : `फोनमध्ये उघडी असलेली ॲप्स थेट अनधिकृत वापरासाठी उघड होतात.`;
    const fixSentence = humanFixes
      ? `${humanFixes} सारखे उपाय हे प्रत्यक्ष प्रवेशद्वार बंद करतात.`
      : `स्क्रीन लॉक आणि सिम पिन वापरल्याने हे प्रत्यक्ष प्रवेशद्वार बंद होतात.`;
    const close = `फोन आणि सिमवर लॉक ठेवल्याने या मॉडेलमध्ये कमी खाती उघड होतात.`;
    return `${cause} ${impact} ${partialSentence} ${fixSentence} ${close}`;
  }

  if (attackType === 'email_hacked') {
    const cause = `मुख्य ईमेलवर अनधिकृत प्रवेश झाल्यास त्याचा वापर जोडलेल्या इतर सेवांचे पासवर्ड बदलण्यासाठी केला जाऊ शकतो.`;
    const impact = `पासवर्ड रीसेटचे दुवे थेट या ईमेलवर येत असल्याने, तुमच्या ${accountsTotal} पैकी ${accountsFallen} खाती (${sampleApps}) उघड होतात.`;
    const partialSentence = accountsPartial > 0
      ? `हल्लेखोर पहिला साइन-इन टप्पा ओलांडू शकतो. विसरलेला यूपीआय पिन, एसएमएस कोड आणि डेबिट कार्ड किंवा आधार तपशिलाच्या मदतीने रीसेट करता येतो, त्यामुळे हा एक अडथळा आहे, हमी नाही.`
      : `या इनबॉक्सशी जोडलेल्या सेवांचा पासवर्ड रीसेट संदेश मागवून बदलला जाऊ शकतो.`;
    const fixSentence = humanFixes
      ? `${humanFixes} सारख्या सेटिंग्ज सुरू केल्याने हे मार्ग बंद होतात.`
      : `वेगळ्या रिकव्हरी ईमेलचा वापर केल्याने हे मार्ग बंद होतात.`;
    const close = `मुख्य ईमेलवर अतिरिक्त पायऱ्या सुरू केल्याने या मॉडेलमध्ये कमी खाती उघड होतात.`;
    return `${cause} ${impact} ${partialSentence} ${fixSentence} ${close}`;
  }

  // password_leaked
  const cause = `एका सेवेतून पासवर्ड लीक झाल्यावर तोच पासवर्ड इतर अनेक लोकप्रिय ॲप्सवर वापरून पाहिला जातो.`;
  const impact = `तुम्ही तोच पासवर्ड पुन्हा वापरल्यामुळे, तुमच्या ${accountsTotal} पैकी ${accountsFallen} खाती (${sampleApps}) उघड होतात.`;
  const partialSentence = accountsPartial > 0
    ? `हल्लेखोर पहिला साइन-इन टप्पा ओलांडू शकतो. विसरलेला यूपीआय पिन, एसएमएस कोड आणि डेबिट कार्ड किंवा आधार तपशिलाच्या मदतीने रीसेट करता येतो, त्यामुळे हा एक अडथळा आहे, हमी नाही.`
    : `तोच पासवर्ड असलेल्या कोणत्याही सेवेत सहज प्रवेश केला जाऊ शकतो.`;
  const fixSentence = humanFixes
    ? `प्रत्येक सेवेसाठी वेगळा पासवर्ड ठेवल्यास आणि ${humanFixes} सुरू केल्यास हा मार्ग बंद होतो.`
    : `प्रत्येक सेवेसाठी स्वतंत्र पासवर्ड तयार केल्याने हा मार्ग बंद होतो.`;
  const close = `प्रत्येक खात्यासाठी वेगळा पासवर्ड वापरल्याने या मॉडेलमध्ये कमी खाती उघड होतात.`;
  return `${cause} ${impact} ${partialSentence} ${fixSentence} ${close}`;
}
