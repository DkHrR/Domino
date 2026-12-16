import { describe, expect, it } from 'vitest';
import { analyzeMessage } from '../src/utils/messageChecker';

describe('Message checker asks_secret OTP false-positive fix', () => {
  it('returns no warning signs for genuine OTP notices that warn not to share', () => {
    const bankOtp =
      '123456 is your OTP for a transaction of Rs 500. Do not share this OTP with anyone.';
    const res1 = analyzeMessage(bankOtp);
    expect(res1.isEmpty).toBe(false);
    expect(res1.signs).toEqual([]);

    const neverShare = 'Never share your OTP with anyone, even bank staff.';
    const res2 = analyzeMessage(neverShare);
    expect(res2.signs).toEqual([]);
  });

  it('flags asks_secret when a message asks to share/send/read out a secret without direct negation', () => {
    const res1 = analyzeMessage('Please share the OTP you receive with me now.');
    expect(res1.signs.map((s) => s.id)).toContain('asks_secret');

    const res2 = analyzeMessage('Read out the code that just arrived and also send your PIN.');
    expect(res2.signs.map((s) => s.id)).toContain('asks_secret');

    const res3 = analyzeMessage('Do not delay. Share your OTP now.');
    expect(res3.signs.map((s) => s.id)).toContain('asks_secret');
  });
});
