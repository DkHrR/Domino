import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade, rankFixes, makeEmergencyOrder } from '../src/engine/cascade';
import { getVerificationEntry } from '../src/utils/verification';
import { VerificationBadge } from '../src/components/VerificationBadge';
import { formatSelfTestStatus } from '../src/utils/aiClient';
import { generateAttackSpecificExplanation } from '../src/engine/explainerTemplates';
import { formatPartialPinExplanation } from '../src/utils/formatters';

const fullGraph = servicesData as ServiceGraphData;

const NEW_TEACHER_PRESET_IDS = [
  'whatsapp',
  'google_classroom',
  'google_meet',
  'zoom',
  'phonepe',
  'google_pay',
  'digilocker',
  'amazon',
  'instagram',
];

describe('Step 8: Verification Badges, UPI Wording, Teacher Preset & AI Error Classification', () => {
  describe('1. Verification badges and popover', () => {
    it('returns "estimate" ("Model estimate") for any service ID missing from verification.json', () => {
      const entry = getVerificationEntry('non_existent_service_xyz');
      expect(entry.checkLevel).toBe('estimate');
      expect(entry.label).toBe('Model estimate');
      expect(entry.hasEntry).toBe(false);
    });

    it('renders popover with "Checked on", "Confirmed" list, "Not confirmed" list, and plain-text Sources', () => {
      const html = renderToStaticMarkup(
        React.createElement(VerificationBadge, {
          serviceId: 'phonepe',
          title: 'PhonePe',
          initialOpen: true,
        })
      );

      expect(html).toContain('Partly checked');
      expect(html).toContain('Checked on 2026-11-26');
      expect(html).toContain('Confirmed');
      expect(html).toContain('PhonePe says every payment needs the UPI PIN.');
      expect(html).toContain('Not confirmed');
      expect(html).toContain('Options vary by bank.');
      expect(html).toContain('https://www.phonepe.com/blog/trust-and-safety/make-safe-digital-payments-with-phonepe/');
      expect(html).not.toContain('<a ');
    });
  });

  describe('2. Honest UPI PIN wording & cause specificity (Step 8 + 8b)', () => {
    it('explainer templates use neutral cause first sentence and no "पिन कोड" in hi or mr across all 4 attacks', () => {
      const attacks = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'] as const;
      for (const attackType of attacks) {
        for (const accountsPartial of [0, 2]) {
          const en = generateAttackSpecificExplanation({
            attackType,
            accountsFallen: 10,
            accountsTotal: 10,
            accountsPartial,
            exposedAppNames: ['WhatsApp', 'PhonePe'],
            topFixNames: ['device_biometric_lock', 'sim_pin'],
            language: 'en',
          });
          if (accountsPartial > 0) {
            if (attackType === 'sim_swap' || attackType === 'phone_stolen') {
              expect(en).toContain('The attacker can get past the first sign-in step.');
            } else {
              expect(en).toContain('Payments still need your UPI PIN, so this is a barrier, not a guarantee.');
            }
            expect(en).toContain('barrier, not a guarantee');
          }
          expect(en.toLowerCase()).not.toContain('partially protected');

          const hi = generateAttackSpecificExplanation({
            attackType,
            accountsFallen: 10,
            accountsTotal: 10,
            accountsPartial,
            exposedAppNames: ['WhatsApp', 'PhonePe'],
            topFixNames: ['device_biometric_lock', 'sim_pin'],
            language: 'hi',
          });
          expect(hi).not.toContain('पिन कोड');
          expect(hi).not.toContain('आंशिक रूप से सुरक्षित');
          if (accountsPartial > 0) {
            expect(hi).toContain('हमलावर पहला साइन-इन चरण पार कर सकता है।');
            expect(hi).toContain('इसलिए यह एक बाधा है, गारंटी नहीं।');
          }

          const mr = generateAttackSpecificExplanation({
            attackType,
            accountsFallen: 10,
            accountsTotal: 10,
            accountsPartial,
            exposedAppNames: ['WhatsApp', 'PhonePe'],
            topFixNames: ['device_biometric_lock', 'sim_pin'],
            language: 'mr',
          });
          expect(mr).not.toContain('पिन कोड');
          expect(mr).not.toContain('अंशतः सुरक्षित');
          if (accountsPartial > 0) {
            expect(mr).toContain('हल्लेखोर पहिला साइन-इन टप्पा ओलांडू शकतो.');
            expect(mr).toContain('त्यामुळे हा एक अडथळा आहे, हमी नाही.');
          }
        }
      }
    });

    it('tailors node tooltip first sentence by trace "via" cause', () => {
      expect(formatPartialPinExplanation('phone_otp')).toMatch(
        /^The attacker can pass the SMS-code step\./
      );
      expect(formatPartialPinExplanation('email_link')).toMatch(
        /^The attacker can sign in through your linked account\./
      );
      expect(formatPartialPinExplanation('other_account:primary_email')).toMatch(
        /^The attacker can sign in through your linked account\./
      );
      expect(formatPartialPinExplanation('unlocked_device')).toMatch(
        /^The phone is open to the attacker\./
      );
      expect(formatPartialPinExplanation('password_reuse')).toMatch(
        /^The leaked password works here\./
      );
    });
  });

  describe('3 & 6. Teacher preset without school_portal, Zoom strong_2fa & Emergency card printout', () => {
    it('computes new Teacher-preset headline counts across all 4 attacks and logs phone_stolen emergency steps', () => {
      const schoolPortal = fullGraph.nodes.find((n) => n.id === 'school_portal');
      expect(schoolPortal?.name).toBe('School portal (varies by school)');

      const zoomNode = fullGraph.nodes.find((n) => n.id === 'zoom');
      expect(zoomNode?.supportedProtections).toContain('strong_2fa');
      expect(zoomNode?.verified).toBe(false);

      const teacherGraph = subsetGraph(fullGraph, NEW_TEACHER_PRESET_IDS);
      const attacks = [
        { type: 'sim_swap' as const },
        { type: 'phone_stolen' as const },
        { type: 'email_hacked' as const },
        { type: 'password_leaked' as const, targetServiceId: 'instagram', reusedOn: ['amazon', 'zoom'] },
      ];

      console.log('\n=== STEP 8 NEW TEACHER PRESET NUMBERS (9 apps + 2 core) ===');
      for (const atk of attacks) {
        const res = computeCascade(teacherGraph, atk, []);
        console.log(
          `${atk.type}: accountsFallen=${res.blastRadius.accountsFallen}/${res.blastRadius.accountsTotal} | exposed=${res.blastRadius.accountsTakeover} | partial(PIN barrier)=${res.blastRadius.accountsPartial} | totalFallenWithSim=${res.blastRadius.fallen}`
        );
      }

      const phoneStolenFixes = rankFixes(teacherGraph, { type: 'phone_stolen' }, []);
      expect(phoneStolenFixes.greedySequence).toEqual(['device_biometric_lock', 'sim_pin']);

      const emergencyPhoneStolen = makeEmergencyOrder(teacherGraph, { type: 'phone_stolen' });
      console.log(`\n=== STEP 8b EMERGENCY CARD (Teacher + phone_stolen) length=${emergencyPhoneStolen.length} ===`);
      for (const step of emergencyPhoneStolen) {
        console.log(`Step ${step.step} [${step.kind}] ${step.name}: ${step.instruction}`);
      }

      const emergencyEmailHacked = makeEmergencyOrder(teacherGraph, { type: 'email_hacked' });
      console.log(`\n=== STEP 8b EMERGENCY CARD (Teacher + email_hacked) length=${emergencyEmailHacked.length} ===`);
      for (const step of emergencyEmailHacked) {
        console.log(`Step ${step.step} [${step.kind}] ${step.name}: ${step.instruction}`);
      }

      // Report step omitted when no financial app is exposed
      const nonFinGraph = subsetGraph(fullGraph, ['whatsapp', 'zoom', 'instagram']);
      const noFinEmergency = makeEmergencyOrder(nonFinGraph, { type: 'phone_stolen' });
      expect(noFinEmergency.some((s) => s.kind === 'REPORT')).toBe(false);

      const phoneStolenCascade = computeCascade(teacherGraph, { type: 'phone_stolen' }, []);
      const deviceStepsCount = emergencyPhoneStolen.filter((s) => s.kind === 'DEVICE').length;
      const reportStepsCount = emergencyPhoneStolen.filter((s) => s.kind === 'REPORT').length;
      const accountStepsCount = emergencyPhoneStolen.filter((s) => s.kind === 'ACCOUNT').length;
      expect(reportStepsCount).toBe(1);
      expect(accountStepsCount).toBe(phoneStolenCascade.fallen.length);
      expect(emergencyPhoneStolen.length).toBe(
        phoneStolenCascade.fallen.length + deviceStepsCount + reportStepsCount
      );
      expect(emergencyPhoneStolen[0].targetId).toBe('phone_number');
      expect(emergencyPhoneStolen[1].kind).toBe('REPORT');
      expect(emergencyPhoneStolen.find((s) => s.targetId === 'whatsapp')?.instruction).toContain(
        'if you add a recovery email, use one that is not your main email.'
      );
    });
  });

  describe('5. AI failure classification from Google response body status/reason', () => {
    it('classifies HTTP 400 with API_KEY_INVALID as "The outside AI service rejected the key"', () => {
      const msg = formatSelfTestStatus({
        ok: false,
        httpStatus: 400,
        model: 'gemini-3.8-flash',
        errorStatus: 'INVALID_ARGUMENT',
        errorReason: 'API_KEY_INVALID',
        errorMessage: 'API key not valid. Please pass a valid API key.',
      });
      expect(msg).toBe('The outside AI service rejected the key');
    });

    it('does NOT say "rejected the key" for an HTTP 400 unrelated to the API key', () => {
      const msg = formatSelfTestStatus({
        ok: false,
        httpStatus: 400,
        model: 'gemini-3.8-flash',
        errorStatus: 'INVALID_ARGUMENT',
        errorReason: 'INVALID_REQUEST',
        errorMessage: 'Invalid JSON payload received.',
      });
      expect(msg.toLowerCase()).not.toContain('rejected the key');
      expect(msg.toLowerCase()).not.toContain('not reachable');
      expect(msg).toContain('The outside AI service request rejected');
    });

    it('classifies RESOURCE_EXHAUSTED and NOT_FOUND by body reason/status rather than HTTP code alone', () => {
      expect(
        formatSelfTestStatus({
          ok: false,
          httpStatus: 403,
          model: 'gemini-3.8-flash',
          errorStatus: 'RESOURCE_EXHAUSTED',
          errorReason: 'RATE_LIMIT_EXCEEDED',
          errorMessage: 'Quota exceeded',
        })
      ).toBe('Rate limited by an outside AI service');

      expect(
        formatSelfTestStatus({
          ok: false,
          httpStatus: 400,
          model: 'gemini-3.8-flash',
          errorStatus: 'NOT_FOUND',
          errorReason: 'MODEL_NOT_FOUND',
          errorMessage: 'Requested model was not found',
        })
      ).toBe('Model unavailable');
    });
  });
});
