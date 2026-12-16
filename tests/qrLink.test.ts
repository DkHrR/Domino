import { describe, expect, it } from 'vitest';
import { QR_BASE_URL } from '../src/data/siteLinks';
import { parseCardHash } from '../src/utils/cardLink';
import { buildQrUrl } from '../src/utils/qrLink';

describe('qrLink and siteLinks', () => {
  it('defaults QR_BASE_URL to the Render URL when VITE_QR_BASE_URL is unset', () => {
    expect(QR_BASE_URL).toBe('https://domino-muf7.onrender.com/');
  });

  it('normalizes trailing slashes to exactly one before the card hash', () => {
    expect(buildQrUrl('https://domino-muf7.onrender.com', 'sim_swap', ['whatsapp', 'phonepe'])).toBe(
      'https://domino-muf7.onrender.com/#card?attack=sim_swap&apps=whatsapp,phonepe'
    );
    expect(buildQrUrl('https://domino-muf7.onrender.com///', 'sim_swap', ['whatsapp'])).toBe(
      'https://domino-muf7.onrender.com/#card?attack=sim_swap&apps=whatsapp'
    );
  });

  it('returns null when no valid app remains or baseUrl is blank', () => {
    expect(buildQrUrl('https://domino-muf7.onrender.com/', 'sim_swap', [])).toBeNull();
    expect(buildQrUrl('https://domino-muf7.onrender.com/', 'sim_swap', ['phone_number', 'unknown_app'])).toBeNull();
    expect(buildQrUrl('   ', 'sim_swap', ['whatsapp'])).toBeNull();
  });

  it('round-trips the hash fragment with parseCardHash', () => {
    const url = buildQrUrl('https://example.com/app', 'sim_swap', ['whatsapp', 'bad_id', 'phonepe', 'whatsapp']);
    expect(url).toBe('https://example.com/app/#card?attack=sim_swap&apps=whatsapp,phonepe');
    const hash = '#' + url!.split('#')[1];
    expect(parseCardHash(hash)).toEqual({
      attack: 'sim_swap',
      appIds: ['whatsapp', 'phonepe'],
    });
  });
});
