import { describe, it, expect } from 'vitest';
import { computeCardWidth, computeCardOverflowFlags } from '../src/components/GraphCanvas';

describe('Step 16d: dynamic cardWidth and honest scroll-hint rules', () => {
  it('computes cardWidth from longest text, clamped to 224..276 (preset vs Select all)', () => {
    // Preset case: longest name "Your phone number (SIM)" = 170px -> 170 + 54 = 224
    const presetWidth = computeCardWidth(
      {
        names: ['Your phone number (SIM)', 'WhatsApp', 'Facebook'],
        statuses: ['Attack source', 'PIN is the last barrier', 'Exposed'],
        steps: ['Weak link', '1 step from the weak link'],
      },
      (txt) => (txt === 'Your phone number (SIM)' ? 170 : txt.length * 6.5)
    );
    expect(presetWidth).toBe(224);

    // Select all case: "School portal (varies by school)" = 225px -> 225 + 54 = 279 -> clamped to 276
    const selectAllWidth = computeCardWidth(
      {
        names: ['School portal (varies by school)', 'WhatsApp'],
        statuses: ['Exposed'],
        steps: ['1 step from the weak link'],
      },
      (txt) => (txt === 'School portal (varies by school)' ? 225 : txt.length * 6.5)
    );
    expect(selectAllWidth).toBe(276);
  });

  it('shows hint and fades only when a card is actually cut off, not for margin only', () => {
    // Margin only: cards sit inside 12..802 (visibleLeft=12, visibleRight=802)
    const marginOnly = computeCardOverflowFlags(
      [
        { left: 28, right: 252 },
        { left: 290, right: 514 },
        { left: 552, right: 776 },
      ],
      12,
      802
    );
    expect(marginOnly).toEqual({
      canScrollLeft: false,
      canScrollRight: false,
      showHint: false,
    });

    // Cut-off card on right: card right=850 > visibleRight=802
    const cutOffRight = computeCardOverflowFlags(
      [
        { left: 28, right: 252 },
        { left: 552, right: 850 },
      ],
      12,
      802
    );
    expect(cutOffRight).toEqual({
      canScrollLeft: false,
      canScrollRight: true,
      showHint: true,
    });

    // Cut-off card on left after scrolling: card left=-20 < visibleLeft=12
    const cutOffLeft = computeCardOverflowFlags(
      [
        { left: -20, right: 204 },
        { left: 500, right: 724 },
      ],
      12,
      802
    );
    expect(cutOffLeft).toEqual({
      canScrollLeft: true,
      canScrollRight: false,
      showHint: true,
    });
  });

  it('neutral state for Quick demo and Teacher at 1280..1920 keeps >= 12px margin and no overflow', () => {
    // Quick demo & Teacher neutral: 3 columns, startX=12, cardWidth=224, colSpacing=260, wrapper clientWidth=814..831, padR=8
    const startX = 12;
    const cardWidth = 224;
    const colSpacing = cardWidth + 36;
    const col2RightInSvg = startX + 2 * colSpacing + cardWidth; // 756
    const padL = 8;
    const padR = 8;

    for (const clientWidth of [814, 831]) {
      const visibleLeft = padL;
      const visibleRight = clientWidth - padR;
      const rightEdgeInWrapper = padL + col2RightInSvg;
      expect(visibleRight - rightEdgeInWrapper).toBeGreaterThanOrEqual(12);
      expect(
        computeCardOverflowFlags(
          [
            { left: padL + startX, right: padL + startX + cardWidth },
            { left: padL + startX + colSpacing, right: padL + startX + colSpacing + cardWidth },
            { left: padL + startX + 2 * colSpacing, right: rightEdgeInWrapper },
          ],
          visibleLeft,
          visibleRight
        )
      ).toEqual({ canScrollLeft: false, canScrollRight: false, showHint: false });
    }
  });
});
