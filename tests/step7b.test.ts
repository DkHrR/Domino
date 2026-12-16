import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { findDuplicateService } from '../src/utils/appMatcher';
import {
  formatSelfTestStatus,
  draftAppWithAI,
  explainCascadeWithAI,
} from '../src/utils/aiClient';
import { EmergencyModal } from '../src/components/EmergencyModal';

const fullGraph = servicesData as ServiceGraphData;

describe('Step 7b: Duplicates, Dialog Accessibility, and AI Status Wording', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Duplicate service & alias matching', () => {
    it('matches known aliases like GPay -> Google Pay and gmail -> Primary Email (Gmail)', () => {
      expect(findDuplicateService('GPay', fullGraph.nodes)?.id).toBe('google_pay');
      expect(findDuplicateService('gmail', fullGraph.nodes)?.id).toBe('primary_email');
    });

    it('ignores case, spaces, and punctuation when matching existing services', () => {
      expect(findDuplicateService('  google   pay! ', fullGraph.nodes)?.id).toBe('google_pay');
      expect(findDuplicateService('whats-app', fullGraph.nodes)?.id).toBe('whatsapp');
      expect(findDuplicateService('DIGI LOCKER', fullGraph.nodes)?.id).toBe('digilocker');
    });

    it('returns undefined for a genuinely new app', () => {
      expect(findDuplicateService('Zerodha Kite', fullGraph.nodes)).toBeUndefined();
    });
  });

  describe('2. Dialog accessibility attributes', () => {
    it('renders EmergencyModal with role="dialog", aria-modal="true", and accessible name', () => {
      const html = renderToStaticMarkup(
        React.createElement(EmergencyModal, {
          isOpen: true,
          onClose: () => {},
          attackName: 'Sim swap fraud',
          emergencyActions: [],
        })
      );

      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');
      expect(html).toContain('aria-labelledby="emergency-modal-title"');
      expect(html).toContain('id="emergency-modal-title"');
      expect(html).toContain('Printable emergency action card');
    });
  });

  describe('3. AI status wording and stubbed outside AI service responses', () => {
    it('returns distinct plain messages for every self-test status and uses "not reachable" only for timeout/network failure', () => {
      const noKey = formatSelfTestStatus({
        ok: false,
        httpStatus: 0,
        model: 'gemini-3.8-flash',
        errorMessage: 'No key configured',
      });
      expect(noKey).toBe('No key configured');
      expect(noKey.toLowerCase()).not.toContain('not reachable');

      for (const code of [400, 401, 403]) {
        const rejected = formatSelfTestStatus({
          ok: false,
          httpStatus: code,
          model: 'gemini-3.8-flash',
          errorMessage: 'API key not valid',
        });
        expect(rejected).toContain('The outside AI service rejected the key');
        expect(rejected.toLowerCase()).not.toContain('not reachable');
      }

      const notFound = formatSelfTestStatus({
        ok: false,
        httpStatus: 404,
        model: 'gemini-3.8-flash',
        errorMessage: 'Model not found',
      });
      expect(notFound).toContain('Model unavailable');
      expect(notFound.toLowerCase()).not.toContain('not reachable');

      const rateLimited = formatSelfTestStatus({
        ok: false,
        httpStatus: 429,
        model: 'gemini-3.8-flash',
        errorMessage: 'Quota exceeded',
      });
      expect(rateLimited).toContain('Rate limited');
      expect(rateLimited.toLowerCase()).not.toContain('not reachable');

      const timedOut = formatSelfTestStatus({
        ok: false,
        httpStatus: 0,
        model: 'gemini-3.8-flash',
        errorMessage: 'The operation was aborted due to timeout',
      });
      expect(timedOut).toContain('No reply in time');
      expect(timedOut.toLowerCase()).toContain('not reachable');

      const networkErr = formatSelfTestStatus({
        ok: false,
        httpStatus: 0,
        model: 'gemini-3.8-flash',
        errorMessage: 'fetch failed',
      });
      expect(networkErr).toBe('The outside AI service not reachable');

      const otherErr = formatSelfTestStatus({
        ok: false,
        httpStatus: 503,
        model: 'gemini-3.8-flash',
        errorMessage: 'Service unavailable',
      });
      expect(otherErr).toBe('The outside AI service error (HTTP 503)');
      expect(otherErr.toLowerCase()).not.toContain('not reachable');
    });

    it('accepts a valid stubbed AI draft with source="ai"', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            source: 'ai',
            draft: {
              id: 'zerodha_kite',
              name: 'Zerodha Kite',
              category: 'financial',
              resetVia: ['phone_otp', 'email_link'],
              supportedProtections: ['strong_2fa'],
              secondSecret: true,
              loggedInOnPhone: true,
              verified: false,
              source: 'ai',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const res = await draftAppWithAI('Zerodha Kite', ['phone_number', 'primary_email'], true);
      expect(res.success).toBe(true);
      expect(res.source).toBe('ai');
      expect(res.draft?.id).toBe('zerodha_kite');
    });

    it('rejects an invalid stubbed AI draft', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            reason: 'ai_unavailable',
            error: "Couldn't estimate this app",
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const res = await draftAppWithAI('Mystery App', ['phone_number', 'primary_email'], true);
      expect(res.success).toBe(false);
      expect(res.reason).toBe('ai_unavailable');
      expect(res.draft).toBeUndefined();
    });

    it('replaces an outside AI service explanation containing a banned phrase with the built-in template', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            source: 'gemini',
            explanation:
              'Your account was hacked right away. Attackers can reset passwords quickly. Turn on strong 2FA now. Contact your telecom operator.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const res = await explainCascadeWithAI(
        {
          attackType: 'sim_swap',
          accountsFallen: 10,
          accountsTotal: 11,
          accountsPartial: 2,
          exposedAppNames: ['WhatsApp', 'Instagram'],
          topFixNames: ['strong_2fa:primary_email'],
        },
        'en',
        true
      );

      expect(res.success).toBe(true);
      expect(res.source).toBe('builtin');
      expect(res.explanation.toLowerCase()).not.toContain('hacked');
    });
  });
});
