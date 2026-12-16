import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import servicesData from '../src/data/services.json';
import { SCAM_STORIES } from '../src/data/scamStories';
import {
  getRingtoneSchedule,
  STAGE_CALLER_LINES,
  STAGE_CHOICES,
  STAGE_GOOD_CALL_LINE,
  STAGE_RISKY_ATTACK,
  STAGE_STORY_ID,
} from '../src/data/stageScript';
import {
  computeStageCascadeResult,
  STAGE_MAX_APPS,
  STAGE_MIN_APPS,
  StageMode,
  toggleStageAppSelection,
} from '../src/components/StageMode';
import { subsetGraph } from '../src/engine/graph';
import { applyProfileToGraph, DEFAULT_PROFILE_SETTINGS } from '../src/engine/profileGraph';
import { computeCascade } from '../src/engine/cascade';
import { ServiceGraphData } from '../src/types/graph';
import { App } from '../src/App';

const fullGraph = servicesData as ServiceGraphData;

const BANNED_WORDS = ['hacked', 'safe', 'safer', 'protected', 'protects', 'ensures', '100%'];
const FORBIDDEN_ORGS = ['TRAI', 'police', 'CBI', 'RBI', 'SBI', 'HDFC', 'ICICI', 'Jio', 'Airtel', 'BSNL'];

describe('Stage Mode part 1', () => {
  it('(i) stage script has no banned words and no real organisation or brand names', () => {
    const allStageText = [
      ...STAGE_CALLER_LINES,
      ...STAGE_CHOICES.map((c) => c.label),
      STAGE_GOOD_CALL_LINE,
    ].join(' ');

    const lower = allStageText.toLowerCase();
    for (const word of BANNED_WORDS) {
      expect(lower).not.toContain(word);
    }
    for (const org of FORBIDDEN_ORGS) {
      expect(lower).not.toContain(org.toLowerCase());
    }
  });

  it('(ii) risky choice attack equals the closestAttack of that story in SCAM_STORIES', () => {
    const story = SCAM_STORIES.find((s) => s.id === STAGE_STORY_ID);
    expect(story).toBeDefined();
    expect(story?.title).toBe('SIM upgrade call');

    const riskyChoice = STAGE_CHOICES.find((c) => c.isRisky);
    expect(riskyChoice).toBeDefined();
    expect(riskyChoice?.label).toBe('Read the code out');
    expect(riskyChoice?.closestAttack).toBe(story?.closestAttack);
    expect(STAGE_RISKY_ATTACK).toBe(story?.closestAttack);
  });

  it('(iii) ringtone schedule is a pure function returning note frequencies and times', () => {
    const s1 = getRingtoneSchedule();
    const s2 = getRingtoneSchedule();
    expect(s1).toEqual(s2);
    expect(s1.cycleDurationSec).toBeGreaterThan(0);
    expect(s1.notes.length).toBeGreaterThanOrEqual(2);
    for (const note of s1.notes) {
      expect(note.frequencyHz).toBeGreaterThan(0);
      expect(note.startSec).toBeGreaterThanOrEqual(0);
      expect(note.durationSec).toBeGreaterThan(0);
    }
  });

  it('(iv) app selection allows at most 5 and START needs at least 3', () => {
    expect(STAGE_MIN_APPS).toBe(3);
    expect(STAGE_MAX_APPS).toBe(5);

    let chosen: string[] = [];
    for (const id of ['whatsapp', 'instagram', 'facebook', 'phonepe', 'google_pay', 'amazon']) {
      chosen = toggleStageAppSelection(chosen, id);
    }
    expect(chosen).toEqual(['whatsapp', 'instagram', 'facebook', 'phonepe', 'google_pay']);
    expect(chosen.length).toBe(5);

    // Toggle one off, then add another
    chosen = toggleStageAppSelection(chosen, 'whatsapp');
    expect(chosen.length).toBe(4);
    chosen = toggleStageAppSelection(chosen, 'amazon');
    expect(chosen.length).toBe(5);

    // Render StageMode with 0 apps -> START disabled
    const html = renderToStaticMarkup(
      React.createElement(StageMode, {
        masterGraph: fullGraph,
        sampleAppIds: ['whatsapp', 'instagram', 'facebook', 'phonepe', 'google_pay'],
        profile: DEFAULT_PROFILE_SETTINGS,
        getAttackDisplayName: () => 'Sim swap fraud',
        onExit: () => {},
      })
    );
    expect(html).toContain('0 of 5 chosen');
    expect(html).toContain('Tap up to 5 apps you use');
    expect(html).toContain('SIMULATION');
    expect(html).toMatch(/data-stage-start-btn="true"[^>]*disabled/);
  });

  it('(v) result N and M equal computeCascade output for the same inputs', () => {
    const chosen = ['whatsapp', 'instagram', 'facebook', 'phonepe', 'google_pay'];
    const stageRes = computeStageCascadeResult(fullGraph, chosen, DEFAULT_PROFILE_SETTINGS, STAGE_RISKY_ATTACK);

    const expectedIds = [...chosen, 'phone_number', 'primary_email'];
    const expectedSub = subsetGraph(
      applyProfileToGraph(fullGraph, expectedIds, DEFAULT_PROFILE_SETTINGS),
      expectedIds
    );
    const directRes = computeCascade(expectedSub, { type: STAGE_RISKY_ATTACK }, new Set());

    expect(stageRes.blastRadius.accountsFallen).toBe(directRes.blastRadius.accountsFallen);
    expect(stageRes.blastRadius.accountsTotal).toBe(directRes.blastRadius.accountsTotal);
  });

  it('(vi) app without #stage still renders the normal Simulator', () => {
    const html = renderToStaticMarkup(React.createElement(App));
    expect(html).toContain('How did it start?');
    expect(html).toContain('Message checker');
    expect(html).not.toContain('data-stage-mode="true"');
  });
});
