import { SCAM_STORIES } from './scamStories';
import { AttackType } from '../types/graph';

const simUpgradeStory = SCAM_STORIES.find((s) => s.title === 'SIM upgrade call');
if (!simUpgradeStory) {
  throw new Error('SIM upgrade call story missing from SCAM_STORIES');
}

export const STAGE_STORY_ID: string = simUpgradeStory.id;
export const STAGE_RISKY_ATTACK: AttackType = simUpgradeStory.closestAttack;

export const STAGE_CALLER_LINES: readonly string[] = [
  'Hello, this is a call about your mobile connection.',
  'Your SIM must be upgraded today or your number will stop working.',
  'I am sending a code to your phone. Please read it out to me now.',
];

export interface StageChoice {
  id: 'read_code' | 'hang_up' | 'call_official';
  label: string;
  isRisky: boolean;
  closestAttack?: AttackType;
}

export const STAGE_CHOICES: readonly StageChoice[] = [
  {
    id: 'read_code',
    label: 'Read the code out',
    isRisky: true,
    closestAttack: simUpgradeStory.closestAttack,
  },
  {
    id: 'hang_up',
    label: 'Hang up',
    isRisky: false,
  },
  {
    id: 'call_official',
    label: 'Say you will call the official number yourself',
    isRisky: false,
  },
];

export const STAGE_GOOD_CALL_LINE =
  'Good call. When unsure, hang up or close it and call 1930 or your bank on the number printed on your card.';

export interface RingtoneNote {
  frequencyHz: number;
  startSec: number;
  durationSec: number;
}

export interface RingtoneSchedule {
  cycleDurationSec: number;
  notes: readonly RingtoneNote[];
}

export function getRingtoneSchedule(): RingtoneSchedule {
  return {
    cycleDurationSec: 2.0,
    notes: [
      { frequencyHz: 440, startSec: 0.0, durationSec: 0.4 },
      { frequencyHz: 480, startSec: 0.0, durationSec: 0.4 },
      { frequencyHz: 440, startSec: 0.6, durationSec: 0.4 },
      { frequencyHz: 480, startSec: 0.6, durationSec: 0.4 },
    ],
  };
}
