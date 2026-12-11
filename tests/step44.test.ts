import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  PASSWORD_DEMO_NOTICE,
  PASSWORD_ERROR_MESSAGE,
  PASSWORD_FOUND_MESSAGE,
  PASSWORD_NOT_FOUND_MESSAGE,
  checkPasswordPwned,
  parsePwnedRangeResponse,
  sha1HexUpper,
} from '../src/utils/pwnedPasswords';
import { PasswordCheckModal } from '../src/components/PasswordCheckModal';
import { CascadeExplainActions } from '../src/components/CascadeExplainActions';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade } from '../src/engine/cascade';

describe('Step 44: Leaked password HIBP range API & modal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes exact uppercase UTF-8 SHA-1 preserving case, spaces, and Unicode', async () => {
    // Known SHA-1 of "password": 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
    expect(await sha1HexUpper('password')).toBe('5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8');
    // Case sensitive: "Password" != "password"
    expect(await sha1HexUpper('Password')).toBe('8BE3C943B1609FFFBFC51AAD666D0A04ADF83C9D');
    // Preserves leading/trailing spaces
    expect(await sha1HexUpper(' password ')).not.toBe('5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8');
    // Preserves Unicode
    const uni = await sha1HexUpper('café🔒');
    expect(uni).toMatch(/^[0-9A-F]{40}$/);
  });

  it('parses range responses strictly: positive match, no match, zero-count padding ignored, and malformed -> null', () => {
    const suffix = '1E4C9B93F3F0682250B6CF8331B7EE68FD8';
    const otherSuffix = '00000000000000000000000000000000001';

    expect(parsePwnedRangeResponse(`${otherSuffix}:2\n${suffix}:1234`, suffix)).toBe(true);
    expect(parsePwnedRangeResponse(`${otherSuffix}:2\n${suffix}:0`, suffix)).toBe(false);
    expect(parsePwnedRangeResponse(`${otherSuffix}:10`, suffix)).toBe(false);

    // Malformed / HTML / empty responses must return null (error, NOT reassuring no-match)
    expect(parsePwnedRangeResponse('', suffix)).toBeNull();
    expect(parsePwnedRangeResponse('<html>502 Bad Gateway</html>', suffix)).toBeNull();
    expect(parsePwnedRangeResponse('SHORT:5', suffix)).toBeNull();
  });

  it('sends ONLY the 5-char prefix, Add-Padding: true, omit credentials, no-store, and handles errors safely', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '1E4C9B93F3F0682250B6CF8331B7EE68FD8:42\nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:0\n',
    });
    vi.stubGlobal('fetch', mockFetch);

    const foundRes = await checkPasswordPwned('password');
    expect(foundRes).toEqual({ status: 'found' });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://api.pwnedpasswords.com/range/5BAA6');
    expect(url).not.toContain('1E4C9');
    expect(init.headers['Add-Padding']).toBe('true');
    expect(init.credentials).toBe('omit');
    expect(init.cache).toBe('no-store');
    expect(init.body).toBeUndefined();

    // Non-200 failure -> error message, never no-match
    mockFetch.mockResolvedValueOnce({ ok: false, status: 503, text: async () => '' });
    expect(await checkPasswordPwned('password')).toEqual({
      status: 'error',
      message: PASSWORD_ERROR_MESSAGE,
    });

    // Network rejection -> error message
    mockFetch.mockRejectedValueOnce(new Error('network error'));
    expect(await checkPasswordPwned('password')).toEqual({
      status: 'error',
      message: PASSWORD_ERROR_MESSAGE,
    });
  });

  it('shows Check a password only in online mode + password_leaked, and obeys copy/no-email rules in modal', () => {
    const fullGraph = servicesData as ServiceGraphData;
    const subGraph = subsetGraph(fullGraph, ['facebook', 'instagram', 'amazon']);
    const pwdCascade = computeCascade(
      subGraph,
      { type: 'password_leaked', targetServiceId: 'facebook', reusedOn: ['instagram'] },
      new Set()
    );

    const hiddenOffline = renderToStaticMarkup(
      React.createElement(CascadeExplainActions, {
        cascade: pwdCascade,
        attack: { type: 'password_leaked', targetServiceId: 'facebook', reusedOn: ['instagram'] },
        aiMode: false,
        graph: subGraph,
        onlineMode: false,
        onOpenPasswordCheck: () => {},
      })
    );
    expect(hiddenOffline).not.toContain('Check a password');

    const shownOnline = renderToStaticMarkup(
      React.createElement(CascadeExplainActions, {
        cascade: pwdCascade,
        attack: { type: 'password_leaked', targetServiceId: 'facebook', reusedOn: ['instagram'] },
        aiMode: false,
        graph: subGraph,
        onlineMode: true,
        onOpenPasswordCheck: () => {},
      })
    );
    expect(shownOnline).toContain('Check a password');

    const modalHtml = renderToStaticMarkup(
      React.createElement(PasswordCheckModal, { isOpen: true, onClose: () => {} })
    );
    expect(modalHtml).toContain('Check a password');
    expect(modalHtml).toContain(PASSWORD_DEMO_NOTICE);
    expect(modalHtml).toContain('type="password"');
    expect(modalHtml).not.toContain('type="email"');

    const modalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/PasswordCheckModal.tsx'),
      'utf8'
    );
    const clientSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/utils/pwnedPasswords.ts'),
      'utf8'
    );
    const combined = [
      PASSWORD_DEMO_NOTICE,
      PASSWORD_FOUND_MESSAGE,
      PASSWORD_NOT_FOUND_MESSAGE,
      PASSWORD_ERROR_MESSAGE,
      modalSrc,
      clientSrc,
    ]
      .join('\n')
      .toLowerCase();
    for (const banned of ['hacked', '100%', 'safe', 'safer', 'protected', 'protects', 'ensures', 'saves', 'password_leaked']) {
      expect(combined).not.toContain(banned);
    }
    expect(modalSrc).not.toMatch(/localStorage|sessionStorage/);
  });
});
