import React from 'react';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import translationReview from '../src/data/translationReview.json';
import { AttackConfig, ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade, makeEmergencyOrder } from '../src/engine/cascade';
import { applyProfileToGraph } from '../src/engine/profileGraph';
import { formatWhyFell } from '../src/utils/formatters';
import { CascadeHeader } from '../src/components/CascadeHeader';
import { getAiDiagnosis } from '../src/utils/aiClient';
import {
  parseEnvText,
  getKeyWarning,
  loadEnvConfig,
  getAiDiagnosisLine,
  scrubApiKey,
} from '../server/env.js';

const fullGraph = servicesData as ServiceGraphData;

describe('Step 10b: Carry-over fixes, AI Diagnosis, and Translation Review', () => {
  it('0a-0f: emergency rationales softened, Classroom & password_reuse tooltips accurate, Not reached chip aria-label', () => {
    const allAttacks: AttackConfig[] = [
      { type: 'sim_swap' },
      { type: 'phone_stolen' },
      { type: 'email_hacked' },
      {
        type: 'password_leaked',
        targetServiceId: 'instagram',
        reusedOn: fullGraph.nodes
          .filter((n) => n.id !== 'phone_number' && n.id !== 'instagram')
          .map((n) => n.id),
      },
    ];

    const hits: Array<{ id: string; rationale: string }> = [];
    const seen = new Set<string>();
    let msRationale = '';

    for (const atk of allAttacks) {
      for (const step of makeEmergencyOrder(fullGraph, atk)) {
        if (step.targetId === 'microsoft_account') {
          msRationale = step.rationale;
        }
        if (/\b(stops|prevents|keeps|protects)\b/i.test(step.rationale)) {
          if (!seen.has(step.targetId)) {
            seen.add(step.targetId);
            hits.push({ id: step.targetId, rationale: step.rationale });
          }
        }
      }
    }

    console.log('\n=== PART 0a Microsoft rationale ===', msRationale);
    expect(msRationale).toBe(
      'Signs out other devices from your Microsoft account (Windows, Outlook, OneDrive).'
    );

    console.log('\n=== PART 0b Rationales still containing stops/prevents/keeps/protects ===');
    for (const h of hits) {
      console.log(`- ${h.id}: ${h.rationale}`);
      // Must be hedged with "helps" rather than an unhedged promise
      expect(h.rationale.toLowerCase()).toContain('helps ');
    }

    // 0c: password_reuse with display name
    const amzNode = fullGraph.nodes.find((n) => n.id === 'amazon');
    const reuseTip = formatWhyFell(
      { id: 'amazon', wave: 0, via: 'password_reuse' },
      amzNode,
      'password_leaked',
      'Instagram'
    );
    expect(reuseTip).toContain('Instagram');
    expect(reuseTip).not.toContain('from instagram');

    // 0d: Google Classroom via school_google_account and primary_email
    const schoolGraph = applyProfileToGraph(fullGraph, ['google_classroom'], {
      schoolGoogleMode: 'school_account',
      schoolRecovery: 'admin_only',
      whatsappRecovery: 'other_or_none',
    });
    const personalGraph = applyProfileToGraph(fullGraph, ['google_classroom'], {
      schoolGoogleMode: 'personal_gmail',
      schoolRecovery: 'admin_only',
      whatsappRecovery: 'other_or_none',
    });
    const schoolClassroom = schoolGraph.nodes.find((n) => n.id === 'google_classroom');
    const personalClassroom = personalGraph.nodes.find((n) => n.id === 'google_classroom');

    const schoolTip = formatWhyFell(
      { id: 'google_classroom', wave: 1, via: 'other_account:school_google_account' },
      schoolClassroom,
      'email_hacked'
    );
    const personalTip = formatWhyFell(
      { id: 'google_classroom', wave: 1, via: 'other_account:primary_email' },
      personalClassroom,
      'email_hacked'
    );

    console.log('\n=== PART 0d Google Classroom tooltips ===');
    console.log('other_account:school_google_account ->', schoolTip);
    console.log('other_account:primary_email         ->', personalTip);

    expect(schoolTip).toContain('your school Google account');
    expect(personalTip).toContain('your primary email');
    expect(schoolTip).not.toContain('Google sign-in from Wave 1');
    expect(personalTip).not.toContain('Google sign-in from Wave 1');

    // 0f: Not reached chip aria-label
    const tGraph = subsetGraph(fullGraph, ['whatsapp', 'instagram', 'phonepe']);
    const chHtml = renderToStaticMarkup(
      React.createElement(CascadeHeader, {
        cascade: computeCascade(tGraph, { type: 'sim_swap' }, []),
        attack: { type: 'sim_swap' },
        enabledProtections: new Set<string>(),
        aiMode: false,
        graph: tGraph,
      })
    );
    const ariaMatch = chHtml.match(/aria-label="(Not reached in this model:[^"]+)"/);
    console.log('\n=== PART 0f Not reached chip aria-label ===', ariaMatch?.[1]);
    expect(ariaMatch?.[1]).toBeTruthy();
    expect(chHtml).toContain('title="Not reached in this model"');
  });

  it('B1 & B3: parses .env with quotes, spaces, CRLF, BOM, placeholders, missing file, and scrubs keys', () => {
    const raw =
      '\uFEFF  GEMINI_API_KEY = "AIzaFakeTestKeyValue1234567890ABCD" \r\n' +
      "GEMINI_MODEL='gemini-2.5-flash'\r\n" +
      '# comment line\r\n' +
      'PORT=3001\r\n';
    const parsed = parseEnvText(raw);
    expect(parsed.GEMINI_API_KEY).toBe('AIzaFakeTestKeyValue1234567890ABCD');
    expect(parsed.GEMINI_MODEL).toBe('gemini-2.5-flash');

    expect(getKeyWarning('')).toContain('empty');
    expect(getKeyWarning('your_gemini_api_key_here')).toContain('placeholder');
    expect(getKeyWarning('paste_key_here_12345678901234567890')).toContain('placeholder');
    expect(getKeyWarning('AIza_xxx_1234567890123456789012345')).toContain('placeholder');
    expect(getKeyWarning('changeme_123456789012345678901234567')).toContain('placeholder');
    expect(getKeyWarning('AIzaShortKey')).toContain('shorter than 30');
    expect(getKeyWarning('AIzaValidLookingKey1234567890123456')).toBeNull();

    // Missing file
    const missingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domino-env-missing-'));
    const missingCfg = loadEnvConfig(missingDir);
    expect(missingCfg.fileExists).toBe(false);
    fs.rmSync(missingDir, { recursive: true, force: true });

    // Scrubbing
    const scrubbed = scrubApiKey('Error with AIzaFakeSecretKey9876543210_xyz in log');
    expect(scrubbed).not.toMatch(/AIza[0-9A-Za-z_-]+/);
    expect(scrubbed).toContain('[REDACTED]');
  });

  it('B2: returns exact plain diagnosis for API_KEY_INVALID, 403, 404, 429, status 0, and 200', () => {
    const cases = [
      {
        input: { ok: false, httpStatus: 400, errorReason: 'API_KEY_INVALID', errorStatus: 'INVALID_ARGUMENT' },
        expected:
          'Key rejected: create a new key in an outside AI service, paste it with no quotes or spaces as NVIDIA_API_KEY=, restart.',
      },
      {
        input: { ok: false, httpStatus: 403, errorStatus: 'PERMISSION_DENIED' },
        expected: 'Key restricted, or the API is not enabled for its project.',
      },
      {
        input: { ok: false, httpStatus: 404, errorStatus: 'NOT_FOUND' },
        expected: 'Model not available to this key: use one of the IDs listed above in NVIDIA_MODEL.',
      },
      {
        input: { ok: false, httpStatus: 429, errorStatus: 'RESOURCE_EXHAUSTED' },
        expected: 'Quota or rate limit reached: wait and retry.',
      },
      {
        input: { ok: false, httpStatus: 0, errorMessage: 'fetch failed' },
        expected: 'No reply: network, firewall or proxy. Try a phone hotspot.',
      },
      {
        input: { ok: true, httpStatus: 200 },
        expected: 'OK.',
      },
    ];

    for (const c of cases) {
      expect(getAiDiagnosisLine(c.input)).toBe(c.expected);
      expect(getAiDiagnosis({ model: 'gemini-2.5-flash', ...c.input })).toBe(c.expected);
    }
  });

  it('C1-C3: translation CSV has UTF-8 BOM & columns, JSON is unreviewed, UI shows/hides notice and AI-written label', () => {
    const csvPath = path.resolve(__dirname, '../docs/translation_review.csv');
    const csvRaw = fs.readFileSync(csvPath, 'utf8');
    expect(csvRaw.startsWith('\uFEFF')).toBe(true);
    const firstLine = csvRaw.slice(1).split(/\r?\n/)[0];
    expect(firstLine).toBe('id,language,english,current_translation,reviewer_correction,approved');

    expect(translationReview).toEqual({
      hi: { reviewedBy: null, reviewedOn: null },
      mr: { reviewedBy: null, reviewedOn: null },
    });

    const tGraph = subsetGraph(fullGraph, ['whatsapp', 'instagram', 'phonepe']);
    const cascade = computeCascade(tGraph, { type: 'sim_swap' }, []);

    // Unreviewed Hindi + Gemini source
    const unreviewedGeminiHtml = renderToStaticMarkup(
      React.createElement(CascadeHeader, {
        cascade,
        attack: { type: 'sim_swap' },
        enabledProtections: new Set<string>(),
        aiMode: true,
        graph: tGraph,
        showTranslationsOverride: true,
        initialExplanation: {
          show: true,
          lang: 'hi',
          text: 'हिंदी व्याख्या',
          source: 'gemini',
        },
      })
    );
    expect(unreviewedGeminiHtml).toContain('This translation has not been reviewed by a native speaker yet.');
    expect(unreviewedGeminiHtml).toContain('AI-written, may contain mistakes');

    // Reviewed Hindi + builtin source
    const reviewedBuiltinHtml = renderToStaticMarkup(
      React.createElement(CascadeHeader, {
        cascade,
        attack: { type: 'sim_swap' },
        enabledProtections: new Set<string>(),
        aiMode: false,
        graph: tGraph,
        showTranslationsOverride: true,
        translationReviewOverride: {
          hi: { reviewedBy: 'A. Deshmukh', reviewedOn: '2026-11-28' },
          mr: { reviewedBy: null, reviewedOn: null },
        },
        initialExplanation: {
          show: true,
          lang: 'hi',
          text: 'हिंदी व्याख्या',
          source: 'builtin',
        },
      })
    );
    expect(reviewedBuiltinHtml).not.toContain('This translation has not been reviewed by a native speaker yet.');
    expect(reviewedBuiltinHtml).not.toContain('AI-written, may contain mistakes');
  });
});
