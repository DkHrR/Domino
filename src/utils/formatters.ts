import { CascadeTraceItem } from '../types/engine';
import { ServiceNode } from '../types/graph';

/**
 * Human-friendly labels for recovery mechanisms in the UI.
 */
export function formatMechanism(mechanism: string): string {
  if (mechanism === 'phone_otp') return 'SMS code';
  if (mechanism === 'email_link') return 'Email link';
  if (mechanism === 'other_account:primary_email' || mechanism === 'other_account:gmail') {
    return 'Google sign-in';
  }
  if (mechanism === 'other_account:facebook') {
    return 'Facebook login';
  }
  if (mechanism === 'other_account:maadhaar') {
    return 'mAadhaar verification';
  }
  if (mechanism === 'other_account:school_google_account') {
    return 'School Google account';
  }
  if (mechanism.startsWith('other_account:')) {
    const parent = mechanism.slice('other_account:'.length);
    return `${parent.replace(/_/g, ' ')} login`;
  }
  return mechanism;
}

function formatStepCount(wave: number): string {
  return `${wave} ${wave === 1 ? 'step' : 'steps'} from the weak link`;
}

/**
 * Returns a human-friendly "Why did this fall?" explanation based on the node's cascade trace.
 * Adheres strictly to the copy rules: no invented jargon, clear causal explanation, zero raw IDs.
 */
export function formatWhyFell(
  traceItem: CascadeTraceItem | undefined,
  node: ServiceNode | undefined,
  attackType?: string,
  targetServiceName?: string,
  enabledProtections?: Set<string>
): string {
  if (!traceItem) {
    return 'Not reached in this model: no recovery path from the weak link led here.';
  }

  const { via, wave } = traceItem;

  if (via === 'root') {
    if (attackType === 'sim_swap') {
      return 'This is the weak link in this scenario. In this model, the attacker controls your phone number through a SIM swap at the telecom operator.';
    }
    if (attackType === 'phone_stolen') {
      return 'This is the weak link in this scenario. In this model, the physical SIM card can be moved from the stolen phone into another device.';
    }
    if (attackType === 'email_hacked') {
      return 'This is the weak link in this scenario. In this model, the attacker has access to your primary email inbox.';
    }
    if (attackType === 'password_leaked') {
      return `This is the weak link in this scenario. In this model, the password for ${node?.name ?? 'this service'} is treated as leaked.`;
    }
    return 'This is the weak link in this scenario.';
  }

  if (via === 'unlocked_device') {
    return 'In this model, the phone has no screen lock, so an app already signed in on the phone can be opened.';
  }

  if (via === 'password_reuse') {
    return `In this model, this account shares the leaked password from ${targetServiceName ?? 'the breached service'} with no second sign-in step turned on.`;
  }

  if (via === 'phone_otp') {
    const conditionalGateUsed =
      node?.conditionalResetVia?.some(
        (c) =>
          c.mechanism === 'phone_otp' &&
          c.requiresAlsoFallen &&
          enabledProtections?.has(c.activeWhenProtectionOn) &&
          (!c.blockedByProtection || !enabledProtections?.has(c.blockedByProtection))
      ) ?? false;
    if (conditionalGateUsed) {
      return `Model estimate: with two-step PIN ON, registering on a new phone still needs the SMS code and resetting the PIN uses your main email — both SIM and Gmail are reached in this model (${formatStepCount(wave)}).`;
    }
    return `Reset can use an SMS code, and the SIM is reached in this model (${formatStepCount(wave)}).`;
  }

  if (via === 'email_link') {
    return `A reset link could be sent to your primary email, which the attacker controls in this model (${formatStepCount(wave)}).`;
  }

  if (via === 'other_account:primary_email' || via === 'other_account:gmail') {
    return `In this model, this account can be reached through your primary email (${formatStepCount(wave)}).`;
  }

  if (via === 'other_account:school_google_account') {
    return `In this model, this account can be reached through your school Google account (${formatStepCount(wave)}).`;
  }

  if (via.startsWith('other_account:')) {
    const label = formatMechanism(via);
    return `In this model, this account can be reached through ${label} (${formatStepCount(wave)}).`;
  }

  return `Reached ${formatStepCount(wave)} via ${via}.`;
}

const PIN_GUARANTEE_SECOND_SENTENCE =
  'Payments still need your UPI PIN, but a forgotten PIN can be reset with a code plus your debit-card or Aadhaar details, so this is a barrier, not a guarantee.';

/**
 * Returns the cause-specific explanation for a partial UPI PIN / MPIN node
 * based on the trace "via" path that reached it.
 */
export function formatPartialPinExplanation(via?: string): string {
  let firstSentence = 'The attacker can pass the first sign-in step.';
  if (via === 'phone_otp') {
    firstSentence = 'The attacker can pass the SMS-code step.';
  } else if (via === 'email_link' || (via && via.startsWith('other_account:'))) {
    firstSentence = 'The attacker can sign in through your linked account.';
  } else if (via === 'unlocked_device') {
    firstSentence = 'The phone is open to the attacker.';
  } else if (via === 'password_reuse') {
    firstSentence = 'The leaked password works here.';
  }
  return `${firstSentence} ${PIN_GUARANTEE_SECOND_SENTENCE}`;
}

/**
 * Category friendly AA-accessible color styles and sentence-case human names.
 */
export const CATEGORY_METADATA: Record<string, { label: string; color: string }> = {
  core: { label: 'Core recovery key', color: '#475569' },
  financial: { label: 'Financial & UPI', color: '#7A4B00' },
  identity: { label: 'Identity & gov', color: '#0F6E8C' },
  communication: { label: 'Communication', color: '#14633E' },
  social: { label: 'Social & media', color: '#9E2118' },
  commerce: { label: 'Shopping & food', color: '#9A3412' },
  transport: { label: 'Travel & rides', color: '#115E59' },
  work: { label: 'Work & classroom', color: '#4338CA' },
  entertainment: { label: 'Entertainment', color: '#5B21B6' },
};
