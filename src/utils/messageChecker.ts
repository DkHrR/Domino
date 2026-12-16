import { SCAM_STORIES } from '../data/scamStories';

export const MAX_MESSAGE_LENGTH = 2000;

export interface WarningSign {
  id: string;
  text: string;
}

export interface MessageAnalysisResult {
  isEmpty: boolean;
  signs: WarningSign[];
  suggestedStoryId?: string;
}

interface WarningRule {
  id: string;
  pattern: RegExp;
  text: string;
}

const SECRET_WORD_GLOBAL_RE = /\b(otp|pin|cvv|password)\b/gi;
const ASK_SECRET_VERB_RE = /\b(share|send|give|tell|read\s+out|enter|reply|forward)\b/gi;
const NEGATION_BEFORE_RE = /\b(do\s+not|don['’]t|never|not\s+to)\b/gi;
const PUNCTUATION_RE = /[^\w\s]/;

function isAskVerbNegated(sentence: string, verbIndex: number): boolean {
  const preceding = sentence.slice(0, verbIndex);
  NEGATION_BEFORE_RE.lastIndex = 0;
  let lastNegEnd = -1;
  let negMatch: RegExpExecArray | null;
  while ((negMatch = NEGATION_BEFORE_RE.exec(preceding)) !== null) {
    lastNegEnd = negMatch.index + negMatch[0].length;
  }
  if (lastNegEnd === -1) return false;

  const between = preceding.slice(lastNegEnd);
  if (PUNCTUATION_RE.test(between)) return false;

  const words = between.trim() ? between.trim().split(/\s+/) : [];
  return words.length <= 2;
}

function asksForSecret(text: string): boolean {
  const sentences = text.split(/(?<=[.!?])\s+|\r?\n+/);
  for (const sentence of sentences) {
    const secretRanges: Array<{ start: number; end: number }> = [];
    SECRET_WORD_GLOBAL_RE.lastIndex = 0;
    let sMatch: RegExpExecArray | null;
    while ((sMatch = SECRET_WORD_GLOBAL_RE.exec(sentence)) !== null) {
      secretRanges.push({ start: sMatch.index, end: sMatch.index + sMatch[0].length });
    }
    if (secretRanges.length === 0) continue;

    ASK_SECRET_VERB_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = ASK_SECRET_VERB_RE.exec(sentence)) !== null) {
      if (isAskVerbNegated(sentence, match.index)) continue;
      const verbStart = match.index;
      const verbEnd = verbStart + match[0].length;
      const hasNearbySecret = secretRanges.some(
        (s) => s.end >= verbStart - 40 && s.start <= verbEnd + 40
      );
      if (hasNearbySecret) {
        return true;
      }
    }
  }
  return false;
}

const WARNING_RULES: readonly WarningRule[] = [
  {
    id: 'urgency',
    pattern: /\b(immediately|within\s+24\s+hours|today|last\s+warning|final\s+notice)\b/i,
    text: 'Urgency wording pushes you to act fast without checking.',
  },
  {
    id: 'account_threat',
    pattern: /\b(blocked|suspended|expire|expired|closed|closing|kyc)\b/i,
    text: 'Account-threat or KYC wording warns that an account may stop working.',
  },
  {
    id: 'remote_access',
    pattern: /\b(anydesk|teamviewer|quicksupport|screen\s*-?\s*shar(?:e|ing))\b/i,
    text: 'Mentions remote-access or screen-sharing tools that may let someone watch or control your phone.',
  },
  {
    id: 'shortened_link',
    pattern: /\b(bit\.ly|tinyurl\.com|tinyurl|t\.co|cutt\.ly|goo\.gl|is\.gd)\b/i,
    text: 'Contains a shortened web link that hides where the address actually leads.',
  },
  {
    id: 'authority_parcel',
    pattern: /\b(police|cbi|customs|parcel)\b/i,
    text: 'Uses police, CBI, customs, or parcel claims to pressure you.',
  },
  {
    id: 'upi_pin_receive',
    pattern: /enter\s+your\s+upi\s+pin\s+to\s+receive\s+money|upi\s+pin\s+to\s+receive/i,
    text: 'Claims you must enter your UPI PIN to receive money; a UPI PIN is only for sending money.',
  },
  {
    id: 'prize_lottery',
    pattern: /\b(prize|lottery)\b/i,
    text: 'Mentions an unexpected prize or lottery win.',
  },
  {
    id: 'sim_upgrade',
    pattern: /\b(sim\s+upgrade|upgrade\s+your\s+sim|5g)\b/i,
    text: 'Mentions a SIM upgrade or 5G switch, which may be used to get a SIM swap code.',
  },
];

const STORY_IDS = new Set(SCAM_STORIES.map((s) => s.id));

function inferSuggestedStoryId(text: string): string | undefined {
  if (/\b(sim\s+upgrade|upgrade\s+your\s+sim|5g)\b/i.test(text) || (/\bsim\b/i.test(text) && /\b(upgrade|5g)\b/i.test(text))) {
    return STORY_IDS.has('sim_upgrade_call') ? 'sim_upgrade_call' : undefined;
  }
  if (/\b(anydesk|teamviewer|quicksupport|screen\s*-?\s*shar(?:e|ing)|police|cbi|customer\s+care)\b/i.test(text)) {
    return STORY_IDS.has('fake_support_call') ? 'fake_support_call' : undefined;
  }
  if (
    (/\bemail\b/i.test(text) && /\b(verify|closing|close|closed|locked)\b/i.test(text)) ||
    /\baccount\s+closing\b/i.test(text)
  ) {
    return STORY_IDS.has('locked_email_notice') ? 'locked_email_notice' : undefined;
  }
  if (
    /\b(kyc|blocked|suspended|expire|expired|closed|login\s+link|sign\s*in)\b/i.test(text) ||
    /https?:\/\/\S+/i.test(text)
  ) {
    return STORY_IDS.has('fake_kyc_message') ? 'fake_kyc_message' : undefined;
  }
  return undefined;
}

export function analyzeMessage(rawText: string): MessageAnalysisResult {
  const trimmed = rawText.slice(0, MAX_MESSAGE_LENGTH).trim();
  if (!trimmed) {
    return { isEmpty: true, signs: [] };
  }

  const signs: WarningSign[] = [];
  for (const rule of WARNING_RULES) {
    if (rule.pattern.test(trimmed)) {
      signs.push({ id: rule.id, text: rule.text });
    }
  }
  if (asksForSecret(trimmed)) {
    signs.push({
      id: 'asks_secret',
      text: 'Asks for an OTP, PIN, CVV, or password that callers or messages should never request.',
    });
  }

  const suggestedStoryId = inferSuggestedStoryId(trimmed);
  return suggestedStoryId ? { isEmpty: false, signs, suggestedStoryId } : { isEmpty: false, signs };
}
