import { describe, it, expect } from 'vitest';
import { buildDraftAppPayload, buildExplainPayload } from '../src/utils/aiClient';
import { sliceExistingNodeIdsForServer } from '../server/env.js';

describe('Step 13c: AI request payload builders and limits', () => {
  it('(a) exact key sets for /api/draft-app and /api/explain payloads', () => {
    const draft = buildDraftAppPayload('Zerodha Kite', ['phone_number', 'primary_email']);
    expect(Object.keys(draft).sort()).toEqual(['appName', 'existingNodeIds']);

    const explain = buildExplainPayload(
      {
        attackType: 'sim_swap',
        accountsFallen: 10,
        accountsTotal: 10,
        accountsPartial: 2,
        exposedAppNames: ['Mobile Number (SIM)', 'Primary Email (Gmail)'],
        topFixNames: ['strong_2fa:primary_email'],
      },
      'en'
    );
    expect(Object.keys(explain).sort()).toEqual([
      'accountsFallen',
      'accountsPartial',
      'accountsTotal',
      'attackType',
      'exposedAppNames',
      'language',
      'topFixNames',
    ]);
  });

  it('(b) caps exposedAppNames at <= 4 and topFixNames at <= 2 even with 10 exposed apps and 6 fixes', () => {
    const tenApps = Array.from({ length: 10 }, (_, i) => `App ${i + 1}`);
    const sixFixes = [
      'strong_2fa:primary_email',
      'strong_2fa:whatsapp',
      'device_biometric_lock',
      'sim_pin',
      'carrier_swap_protection',
      'upi_daily_limit',
    ];
    const explain = buildExplainPayload(
      {
        attackType: 'sim_swap',
        accountsFallen: 10,
        accountsTotal: 12,
        accountsPartial: 2,
        exposedAppNames: tenApps,
        topFixNames: sixFixes,
      },
      'hi'
    );
    console.log('\n=== STEP 13c ITEM 5 EXAMPLE EXPLAIN BODY ===', JSON.stringify(explain));
    expect(explain.exposedAppNames.length).toBeLessThanOrEqual(4);
    expect(explain.topFixNames.length).toBeLessThanOrEqual(2);
  });

  it('(c) slices existingNodeIds to at most 30 entries for the server prompt', () => {
    const fortyIds = Array.from({ length: 40 }, (_, i) => `service_${i + 1}`);
    const draft = buildDraftAppPayload('Test App', fortyIds);
    const sliced = sliceExistingNodeIdsForServer(draft.existingNodeIds);
    expect(sliced.length).toBeLessThanOrEqual(30);
    expect(sliced.length).toBe(30);
  });
});
