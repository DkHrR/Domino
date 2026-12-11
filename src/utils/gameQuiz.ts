import { AttackType } from '../types/graph';

export interface GamePickRecord {
  turn: number;
  bundleId: string;
  bundleLabel: string;
  prevCount: number;
  newCount: number;
  delta: number;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  choices: [string, string, string];
  correctIndex: 0 | 1 | 2;
  feedback: string;
}

const ATTACK_LABELS: Record<AttackType, string> = {
  sim_swap: 'Sim swap fraud',
  phone_stolen: 'Stolen phone',
  email_hacked: 'Breached email',
  password_leaked: 'Leaked password',
};

const ATTACK_OFFSET: Record<AttackType, number> = {
  sim_swap: 0,
  phone_stolen: 1,
  email_hacked: 2,
  password_leaked: 0,
};

const Q1_MECHANISM_BANK: Record<AttackType, QuizQuestion> = {
  sim_swap: {
    id: 'q1-sim-swap',
    prompt: 'Why can a SIM swap let someone into accounts without touching your phone?',
    choices: [
      'It copies every password saved inside your old phone browser',
      'SMS login and reset codes for your number go to their duplicate SIM',
      'Mobile towers share your email inbox with nearby devices',
    ],
    correctIndex: 1,
    feedback:
      'When an operator moves your phone number onto another SIM, text-message codes are delivered to that SIM instead.',
  },
  phone_stolen: {
    id: 'q1-phone-stolen',
    prompt: 'Why do both a screen lock and a SIM PIN matter when a phone is stolen?',
    choices: [
      'Screen lock alone stops anyone from placing your SIM into a different phone',
      'Your phone erases all apps automatically after five minutes away from home',
      'Screen lock slows access to signed-in apps, and a SIM PIN slows SIM reuse elsewhere',
    ],
    correctIndex: 2,
    feedback:
      'A screen lock covers your handset, while a SIM PIN adds a lock if the physical card is moved to another phone.',
  },
  email_hacked: {
    id: 'q1-email-hacked',
    prompt: 'Why does losing control of your main email put other apps at risk?',
    choices: [
      'Many apps send password-reset links and login codes to that same inbox',
      'Every app stores its bank card PIN directly inside your email drafts',
      'Changing an email password automatically opens all banking apps',
    ],
    correctIndex: 0,
    feedback:
      'Anyone who can read your main inbox can open password-reset emails for apps linked to it.',
  },
  password_leaked: {
    id: 'q1-password-leaked',
    prompt: 'Why can one leaked password affect a second account?',
    choices: [
      'Web browsers share saved logins across every site when you sign out',
      'The same password was reused there',
      'Passwords reset at midnight and email themselves to other apps',
    ],
    correctIndex: 1,
    feedback:
      'Attackers test leaked email-and-password pairs across other popular apps where that password was reused.',
  },
};

function buildUniqueDistractors(
  correctText: string,
  candidates: string[]
): [string, string] {
  const chosen: string[] = [];
  for (const item of candidates) {
    if (item !== correctText && !chosen.includes(item)) {
      chosen.push(item);
      if (chosen.length === 2) break;
    }
  }
  while (chosen.length < 2) {
    const fallback = `No account numbers changed during that step (${chosen.length + 1}).`;
    if (fallback !== correctText && !chosen.includes(fallback)) {
      chosen.push(fallback);
    }
  }
  return [chosen[0], chosen[1]];
}

/**
 * Builds the 2-question scenario-and-round quiz from the completed game round.
 * Question 1 covers the attack mechanism; Question 2 uses the player's actual recorded move counts.
 */
export function buildRoundQuiz(
  attackType: AttackType,
  picks: GamePickRecord[],
  totalAccounts: number
): QuizQuestion[] {
  const q1 = Q1_MECHANISM_BANK[attackType];
  if (picks.length === 0) {
    return [q1];
  }

  // Prefer highlighting a zero-impact move if the player made one, otherwise highlight the opening move
  const target = picks.find((p) => p.delta === 0) ?? picks[0];
  const attackLabel = ATTACK_LABELS[attackType];

  let correctText: string;
  let candidates: string[];
  let feedback: string;

  if (target.delta === 0) {
    const altLow = target.prevCount >= 2 ? target.prevCount - 1 : Math.min(totalAccounts, target.prevCount + 2);
    correctText = `Exposure stayed at ${target.prevCount} (no change this turn), and the turn still counted.`;
    candidates = [
      `Exposure dropped from ${target.prevCount} to 0 immediately.`,
      `Exposure fell from ${target.prevCount} to ${altLow} during that turn.`,
      'The move was refunded without spending a turn.',
    ];
    feedback = `Because none of the remaining exposed accounts depended on ${target.bundleLabel}, exposure stayed at ${target.prevCount} and one move was spent.`;
  } else if (target.newCount === 0) {
    correctText = `Exposure dropped from ${target.prevCount} to 0, leaving no exposed accounts in this model.`;
    const midCount = Math.max(1, Math.min(target.prevCount - 1, Math.floor(target.prevCount / 2)));
    candidates = [
      `Exposure stayed at ${target.prevCount} with no change that turn.`,
      target.prevCount >= 2
        ? `Exposure fell partway from ${target.prevCount} to ${midCount}, leaving ${midCount} exposed.`
        : `You needed to play two more moves before exposure changed.`,
      `Exposure climbed above ${totalAccounts} because another account opened.`,
    ];
    feedback = `${target.bundleLabel} blocked the remaining open path in ${attackLabel}, cutting exposure from ${target.prevCount} to 0 in that turn.`;
  } else {
    const unit = target.delta === 1 ? 'account' : 'accounts';
    correctText = `Exposure fell from ${target.prevCount} to ${target.newCount} (${target.delta} fewer ${unit} exposed in this model).`;
    candidates = [
      `Exposure dropped all the way from ${target.prevCount} to 0, ending the round.`,
      `Exposure stayed flat at ${target.prevCount} with zero reduction that turn.`,
      `Exposure rose from ${target.prevCount} to ${Math.min(totalAccounts, target.prevCount + 1)} accounts.`,
    ];
    feedback = `${target.bundleLabel} stopped ${target.delta} ${unit} from falling in ${attackLabel}, lowering exposure from ${target.prevCount} to ${target.newCount}.`;
  }

  const [d0, d1] = buildUniqueDistractors(correctText, candidates);
  const correctIndex = ((ATTACK_OFFSET[attackType] + target.turn + target.prevCount + target.newCount) %
    3) as 0 | 1 | 2;

  const choices: [string, string, string] = ['', '', ''];
  let dPtr = 0;
  for (let i = 0; i < 3; i++) {
    if (i === correctIndex) {
      choices[i] = correctText;
    } else {
      choices[i] = dPtr === 0 ? d0 : d1;
      dPtr++;
    }
  }

  const q2: QuizQuestion = {
    id: `q2-round-${attackType}-${target.turn}-${target.bundleId}`,
    prompt: `What happened when you played ${target.bundleLabel}?`,
    choices,
    correctIndex,
    feedback,
  };

  return [q1, q2];
}
