import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import servicesData from '../src/data/services.json';
import {
  formatAttackerReachedLine,
  formatExtraCheckLine,
  formatFakeClock,
  formatVictimNotificationLine,
  getFallOrderIds,
  getFallSchedule,
  STAGE_FEWER_EXPOSED_SENTENCE,
  STAGE_MAX_FALL_MS,
  STAGE_RISKY_ATTACK,
  STAGE_SIM_SWAP_OPENING_LOGS,
} from '../src/data/stageScript';
import {
  computeStageCascadeResult,
  getStageStrong2faBundle,
} from '../src/components/StageMode';
import { applyProfileToGraph, DEFAULT_PROFILE_SETTINGS } from '../src/engine/profileGraph';
import { computeCascade } from '../src/engine/cascade';
import { subsetGraph } from '../src/engine/graph';
import { ServiceGraphData } from '../src/types/graph';

const fullGraph = servicesData as ServiceGraphData;

const BANNED_WORDS = [
  'hacked',
  'safe',
  'safer',
  'protected',
  'protects',
  'ensures',
  '100%',
  'shield',
  'blocked',
];

const FORBIDDEN_ORGS = ['TRAI', 'police', 'CBI', 'RBI', 'SBI', 'HDFC', 'ICICI', 'Jio', 'Airtel', 'BSNL'];

describe('Stage Mode part 2a: Theatre and Apply rewind', () => {
  it('(i) getFallSchedule is pure, total <= 14000 ms for counts 1, 6, 10, 31, and offsets strictly increase', () => {
    for (const count of [1, 6, 10, 31]) {
      const a = getFallSchedule(count);
      const b = getFallSchedule(count);
      expect(a).toEqual(b);
      expect(a).toHaveLength(count);

      for (let i = 0; i < a.length; i++) {
        expect(a[i].index).toBe(i);
        expect(a[i].frequencyHz).toBeGreaterThan(0);
        if (i > 0) {
          expect(a[i].offsetMs).toBeGreaterThan(a[i - 1].offsetMs);
        }
      }
      expect(a[a.length - 1].offsetMs).toBeLessThanOrEqual(STAGE_MAX_FALL_MS);
    }
    expect(getFallSchedule(0)).toEqual([]);
  });

  it('(ii) getFallOrderIds returns exactly the exposed account ids with no extras and none missing', () => {
    const chosen = ['whatsapp', 'instagram', 'facebook', 'phonepe', 'google_pay'];
    const accountIds = [...chosen, 'primary_email'];
    const cascade = computeStageCascadeResult(fullGraph, chosen, DEFAULT_PROFILE_SETTINGS, 'sim_swap');
    const order = getFallOrderIds(cascade, accountIds);

    const expected = cascade.exposed.filter((id) => accountIds.includes(id));
    expect(new Set(order)).toEqual(new Set(expected));
    expect(order.length).toBe(expected.length);
  });

  it('(iii) after Apply, K equals computeCascade with bundle protections and K <= N', () => {
    const chosen = ['whatsapp', 'instagram', 'facebook', 'phonepe', 'google_pay'];
    const before = computeStageCascadeResult(fullGraph, chosen, DEFAULT_PROFILE_SETTINGS, 'sim_swap');
    const bundle = getStageStrong2faBundle(fullGraph, chosen, DEFAULT_PROFILE_SETTINGS, 'sim_swap');
    expect(bundle).not.toBeNull();
    expect(bundle!.label).toBe('Strong 2FA Everywhere');

    const after = computeStageCascadeResult(
      fullGraph,
      chosen,
      DEFAULT_PROFILE_SETTINGS,
      'sim_swap',
      bundle!.protections
    );

    const ids = [...chosen, 'phone_number', 'primary_email'];
    const directSub = subsetGraph(
      applyProfileToGraph(fullGraph, ids, DEFAULT_PROFILE_SETTINGS),
      ids
    );
    const directAfter = computeCascade(directSub, { type: 'sim_swap' }, new Set(bundle!.protections));

    const N = before.blastRadius.accountsFallen;
    const K = after.blastRadius.accountsFallen;
    expect(K).toBe(directAfter.blastRadius.accountsFallen);
    expect(K).toBeLessThanOrEqual(N);
  });

  it('(iv) all log and notification strings contain no banned words, no currency signs, and no forbidden org names', () => {
    const sampleNames = ['WhatsApp', 'Primary Email (Gmail)', 'PhonePe'];
    const lines = [
      ...STAGE_SIM_SWAP_OPENING_LOGS,
      ...sampleNames.map((n, i) => `${formatFakeClock(i)} ${formatAttackerReachedLine(n)}`),
      ...sampleNames.map((n) => formatVictimNotificationLine(n)),
      ...sampleNames.map((n) => formatExtraCheckLine(n)),
      STAGE_FEWER_EXPOSED_SENTENCE.replace('This does not mean your accounts are safe.', ''),
    ];

    const joined = lines.join(' ');
    const lower = joined.toLowerCase();

    for (const word of BANNED_WORDS) {
      expect(lower).not.toContain(word);
    }
    for (const org of FORBIDDEN_ORGS) {
      expect(lower).not.toContain(org.toLowerCase());
    }
    expect(joined).not.toMatch(/[₹$€£]/);
  });

  it('(v) & (vi) StageMode handles Skip, S key, and prefers-reduced-motion to show the final state at once', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/StageMode.tsx'),
      'utf8'
    );
    expect(src).toContain('handleSkipTheatre');
    expect(src).toContain("e.key === 's' || e.key === 'S'");
    expect(src).toContain('prefersReducedMotionEnabled()');
    expect(src).toContain('setFallenTileIds(fallOrderIds)');
    expect(src).toContain('setFallDone(true)');
    expect(src).not.toContain('text-xs\n');
  });

  it('(vii) STAGE_RISKY_ATTACK equals sim_swap', () => {
    expect(STAGE_RISKY_ATTACK).toBe('sim_swap');
  });
});
