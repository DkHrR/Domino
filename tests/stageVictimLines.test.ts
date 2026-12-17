import { describe, expect, it } from 'vitest';
import {
  formatVictimNotificationLine,
  formatVictimRewoundLine,
} from '../src/data/stageScript';

describe('Stage Mode victim notification formatters', () => {
  it('keeps the existing line for accounts still exposed', () => {
    expect(formatVictimNotificationLine('WhatsApp')).toBe(
      'WhatsApp: sign-in on another device'
    );
  });

  it('uses the rewound line for accounts no longer exposed and avoids the word blocked', () => {
    const line = formatVictimRewoundLine('WhatsApp');
    expect(line).toBe('WhatsApp: extra check needed, not reached in this model');
    expect(line.toLowerCase()).not.toContain('blocked');
  });
});
