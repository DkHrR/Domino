import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OTHER_CHOICE_RESPONSE, SCAM_STORIES } from '../src/data/scamStories';
import { ScamStories } from '../src/components/ScamStories';
import { AttackType } from '../src/types/graph';

const VALID_ATTACK_IDS: readonly AttackType[] = [
  'sim_swap',
  'phone_stolen',
  'email_hacked',
  'password_leaked',
];

const BANNED_WORDS = ['hacked', 'safe', 'safer', 'protected', 'protects', 'ensures', '100%'];

describe('How did it start? scam stories', () => {
  it('defines exactly 4 stories with valid closestAttack ids and no banned words', () => {
    expect(SCAM_STORIES).toHaveLength(4);

    for (const story of SCAM_STORIES) {
      expect(VALID_ATTACK_IDS).toContain(story.closestAttack);
      expect(story.choices).toHaveLength(2);

      const combined = [
        story.title,
        story.scenario,
        story.question,
        story.choices[0],
        story.choices[1],
      ]
        .join(' ')
        .toLowerCase();

      for (const word of BANNED_WORDS) {
        expect(combined).not.toContain(word);
      }
      expect(combined).not.toContain('risky');
    }

    const otherLower = OTHER_CHOICE_RESPONSE.toLowerCase();
    for (const word of BANNED_WORDS) {
      expect(otherLower).not.toContain(word);
    }
  });

  it('renders the neutral How did it start? card with all 4 story buttons and >= 14px text', () => {
    const html = renderToStaticMarkup(
      React.createElement(ScamStories, {
        onSelectRiskyAttack: () => {},
      })
    );
    expect(html).toContain('How did it start?');
    expect(html).toContain('Fake KYC message');
    expect(html).toContain('Fake support call');
    expect(html).toContain('SIM upgrade call');
    expect(html).toContain('Locked email notice');
    expect(html).not.toContain('text-xs');
  });
});
