import { describe, expect, it } from 'vitest';
import { buildCardLink, MAX_CARD_HASH_LENGTH, parseCardHash } from '../src/utils/cardLink';

describe('Card link hash parser and builder', () => {
  it('parses a valid card link into attack and deduplicated valid appIds', () => {
    expect(parseCardHash('#card?attack=sim_swap&apps=whatsapp,phonepe')).toEqual({
      attack: 'sim_swap',
      appIds: ['whatsapp', 'phonepe'],
    });
  });

  it('returns null for unknown attack, #stage, missing apps, or over 400 chars', () => {
    expect(parseCardHash('#card?attack=evil&apps=whatsapp')).toBeNull();
    expect(parseCardHash('#stage')).toBeNull();
    expect(parseCardHash('#card?attack=sim_swap&apps=')).toBeNull();
    expect(parseCardHash('#card?attack=sim_swap&apps=unknown_app')).toBeNull();

    const longHash = `#card?attack=sim_swap&apps=whatsapp,${'a'.repeat(MAX_CARD_HASH_LENGTH)}`;
    expect(longHash.length).toBeGreaterThan(MAX_CARD_HASH_LENGTH);
    expect(parseCardHash(longHash)).toBeNull();
  });

  it('drops unknown apps, duplicates, phone_number, and primary_email while preserving order', () => {
    expect(
      parseCardHash(
        '#card?attack=email_hacked&apps=phone_number,whatsapp,unknown_x,primary_email,phonepe,whatsapp'
      )
    ).toEqual({
      attack: 'email_hacked',
      appIds: ['whatsapp', 'phonepe'],
    });
  });

  it('never throws and safely drops or returns null for hostile or malformed percent-encoding inputs', () => {
    for (const bad of [
      '#card?attack=sim_swap&apps=<script>alert(1)</script>',
      '#card?attack=sim_swap&apps=../../x',
      '#card?attack=sim_swap&apps=%00',
      '#card?attack=sim_swap&apps=%E0%A4%A',
      '#card?attack=%E0%A4%A&apps=whatsapp',
    ]) {
      expect(() => parseCardHash(bad)).not.toThrow();
      expect(parseCardHash(bad)).toBeNull();
    }
  });

  it('round-trips through buildCardLink and parseCardHash', () => {
    const link = buildCardLink('password_leaked', ['instagram', 'facebook', 'whatsapp']);
    expect(link).toBe('#card?attack=password_leaked&apps=instagram,facebook,whatsapp');
    expect(parseCardHash(link)).toEqual({
      attack: 'password_leaked',
      appIds: ['instagram', 'facebook', 'whatsapp'],
    });
  });
});
