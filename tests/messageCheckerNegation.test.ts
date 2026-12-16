import { describe, expect, it } from 'vitest';
import { analyzeMessage } from '../src/utils/messageChecker';

function hasAsksSecret(text: string): boolean {
  return analyzeMessage(text).signs.some((s) => s.id === 'asks_secret');
}

describe('messageChecker asks_secret negation and 40-char window', () => {
  it('does not fire when negated with 0, 1, or 2 words and no punctuation', () => {
    expect(hasAsksSecret('Do not share your OTP with anyone.')).toBe(false);
    expect(hasAsksSecret("Don't ever send your PIN.")).toBe(false);
    expect(hasAsksSecret('Never just blindly give your CVV.')).toBe(false);
    expect(hasAsksSecret('We advise not to quickly enter your password.')).toBe(false);
  });

  it('fires when more than 2 words sit between negation and ask verb', () => {
    expect(hasAsksSecret('Do not hesitate to always share your OTP.')).toBe(true);
  });

  it('fires when punctuation sits between negation and ask verb', () => {
    expect(hasAsksSecret('Do not, share your OTP.')).toBe(true);
    expect(hasAsksSecret('Never: send your PIN.')).toBe(true);
  });

  it('fires when secret word is within 40 chars before or after an un-negated ask verb', () => {
    expect(hasAsksSecret('Please enter your OTP now.')).toBe(true);
    expect(hasAsksSecret('Your OTP is ready, please enter it now.')).toBe(true);
  });

  it('does not fire when secret word is more than 40 chars away from the ask verb', () => {
    expect(
      hasAsksSecret(
        'Please share your feedback with our customer care support desk today about your OTP.'
      )
    ).toBe(false);
  });

  it('fires when negation is in an earlier sentence', () => {
    expect(hasAsksSecret('Do not worry. Share your OTP now.')).toBe(true);
  });
});
