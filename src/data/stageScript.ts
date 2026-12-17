import { SCAM_STORIES } from './scamStories';
import { AttackType } from '../types/graph';
import { CascadeResult } from '../types/engine';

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

export interface FallStep {
  index: number;
  offsetMs: number;
  frequencyHz: number;
}

export const STAGE_MAX_FALL_MS = 14000;

export function getFallSchedule(count: number): FallStep[] {
  if (count <= 0) return [];
  const firstOffset = 400;
  if (count === 1) {
    return [{ index: 0, offsetMs: firstOffset, frequencyHz: 320 }];
  }
  const maxSpan = STAGE_MAX_FALL_MS - firstOffset;
  const stepMs = Math.max(1, Math.min(900, Math.floor(maxSpan / (count - 1))));
  return Array.from({ length: count }, (_, idx) => ({
    index: idx,
    offsetMs: firstOffset + idx * stepMs,
    frequencyHz: 320 + (idx % 6) * 28,
  }));
}

export function getFallOrderIds(
  cascade: CascadeResult,
  accountIds: readonly string[]
): string[] {
  const accountSet = new Set(accountIds);
  const exposedSet = new Set(cascade.exposed.filter((id) => accountSet.has(id)));
  const ordered: string[] = [];
  const seen = new Set<string>();

  for (const wave of cascade.waves) {
    for (const id of wave) {
      if (exposedSet.has(id) && !seen.has(id)) {
        seen.add(id);
        ordered.push(id);
      }
    }
  }
  for (const id of cascade.exposed) {
    if (exposedSet.has(id) && !seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  return ordered;
}

export const STAGE_SIM_SWAP_OPENING_LOGS: readonly string[] = [
  'Number moved to a new SIM (simulated)',
  "Codes now arrive on the attacker's device (simulated)",
];

export const STAGE_FEWER_EXPOSED_SENTENCE =
  'Fewer accounts exposed in this model. This does not mean your accounts are safe.';

export function formatFakeClock(stepIndex: number): string {
  const totalSec = (stepIndex + 1) * 3;
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `[${mins}:${secs}]`;
}

export function formatAttackerReachedLine(displayName: string): string {
  return `${displayName} reached (simulated)`;
}

export function formatVictimNotificationLine(displayName: string): string {
  return `${displayName}: sign-in on another device`;
}

export function formatVictimRewoundLine(displayName: string): string {
  return `${displayName}: extra check needed, not reached in this model`;
}

export function formatExtraCheckLine(displayName: string): string {
  return `Extra check needed on ${displayName} (simulated)`;
}
