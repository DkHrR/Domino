import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  generateAttackSpecificExplanation,
  getHumanProtectionLabel,
} from '../src/engine/explainerTemplates.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const TOKENS = {
  accountsFallen: 999111,
  accountsTotal: 999222,
  sampleApps: '__SAMPLE_APPS__',
  humanFixes: '__HUMAN_FIXES__',
};

function renderWithPlaceholders(text) {
  return String(text)
    .replaceAll(String(TOKENS.accountsFallen - 1), '{moreCount}')
    .replaceAll(String(TOKENS.accountsFallen), '{accountsFallen}')
    .replaceAll(String(TOKENS.accountsTotal), '{accountsTotal}')
    .replaceAll(TOKENS.sampleApps, '{sampleApps}')
    .replaceAll(TOKENS.humanFixes, '{humanFixes}');
}

function buildRowsFromTemplates() {
  const rows = [];

  const protSpecs = [
    { id: 'prot.device_biometric_lock', protId: 'device_biometric_lock', names: {} },
    { id: 'prot.sim_pin', protId: 'sim_pin', names: {} },
    { id: 'prot.carrier_swap_protection', protId: 'carrier_swap_protection', names: {} },
    { id: 'prot.upi_daily_limit', protId: 'upi_daily_limit', names: {} },
    { id: 'prot.strong_2fa.whatsapp', protId: 'strong_2fa:whatsapp', names: { whatsapp: '{appName}' } },
    { id: 'prot.strong_2fa.primary_email', protId: 'strong_2fa:primary_email', names: {} },
    { id: 'prot.strong_2fa.generic', protId: 'strong_2fa:__APP__', names: { __APP__: '{appName}' } },
    { id: 'prot.separate_recovery_email', protId: 'separate_recovery_email:__APP__', names: { __APP__: '{appName}' } },
    { id: 'prot.unique_password', protId: 'unique_password:__APP__', names: { __APP__: '{appName}' } },
  ];

  for (const spec of protSpecs) {
    const en = getHumanProtectionLabel(spec.protId, 'en', spec.names);
    for (const lang of ['hi', 'mr']) {
      rows.push({
        id: spec.id,
        language: lang,
        english: en,
        current_translation: getHumanProtectionLabel(spec.protId, lang, spec.names),
      });
    }
  }

  // Zero-exposed variants
  for (const variant of [
    { id: 'zero.with_fixes', topFixNames: [TOKENS.humanFixes] },
    { id: 'zero.no_fixes', topFixNames: [] },
  ]) {
    const en = renderWithPlaceholders(
      generateAttackSpecificExplanation({
        attackType: 'sim_swap',
        accountsFallen: 0,
        accountsTotal: TOKENS.accountsTotal,
        accountsPartial: 0,
        exposedAppNames: [],
        topFixNames: variant.topFixNames,
        language: 'en',
      })
    );
    for (const lang of ['hi', 'mr']) {
      rows.push({
        id: variant.id,
        language: lang,
        english: en,
        current_translation: renderWithPlaceholders(
          generateAttackSpecificExplanation({
            attackType: 'sim_swap',
            accountsFallen: 0,
            accountsTotal: TOKENS.accountsTotal,
            accountsPartial: 0,
            exposedAppNames: [],
            topFixNames: variant.topFixNames,
            language: lang,
          })
        ),
      });
    }
  }

  // All 4 attacks x 2 variants (covering partial > 0 / === 0 and withFixes / noFixes)
  for (const attackType of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
    const variants = [
      {
        suffix: 'partial_with_fixes',
        accountsPartial: 1,
        exposedAppNames: [TOKENS.sampleApps],
        topFixNames: [TOKENS.humanFixes],
      },
      {
        suffix: 'no_partial_default_fix',
        accountsPartial: 0,
        exposedAppNames: [],
        topFixNames: [],
      },
    ];
    for (const v of variants) {
      const en = renderWithPlaceholders(
        generateAttackSpecificExplanation({
          attackType,
          accountsFallen: TOKENS.accountsFallen,
          accountsTotal: TOKENS.accountsTotal,
          accountsPartial: v.accountsPartial,
          exposedAppNames: v.exposedAppNames,
          topFixNames: v.topFixNames,
          language: 'en',
        })
      );
      for (const lang of ['hi', 'mr']) {
        rows.push({
          id: `${attackType}.${v.suffix}`,
          language: lang,
          english: en,
          current_translation: renderWithPlaceholders(
            generateAttackSpecificExplanation({
              attackType,
              accountsFallen: TOKENS.accountsFallen,
              accountsTotal: TOKENS.accountsTotal,
              accountsPartial: v.accountsPartial,
              exposedAppNames: v.exposedAppNames,
              topFixNames: v.topFixNames,
              language: lang,
            })
          ),
        });
      }
    }
  }

  return rows;
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const rows = buildRowsFromTemplates();
const lines = ['id,language,english,current_translation,reviewer_correction,approved'];
for (const r of rows) {
  lines.push([r.id, r.language, r.english, r.current_translation, '', ''].map(csvEscape).join(','));
}

const outPath = path.join(ROOT, 'docs', 'translation_review.csv');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, '\uFEFF' + lines.join('\r\n') + '\r\n', 'utf8');

const countsByPrefix = {};
for (const r of rows) {
  const prefix = r.id.split('.')[0] + '.*';
  countsByPrefix[prefix] = (countsByPrefix[prefix] || 0) + 1;
}
console.log(`Wrote ${rows.length} rows to ${outPath}`);
console.log('Counts by id prefix:', JSON.stringify(countsByPrefix));
