import { describe, it, expect } from 'vitest';
import servicesData from '../src/data/services.json';
import { AttackConfig, ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade } from '../src/engine/cascade';
import { generateAttackSpecificExplanation } from '../src/engine/explainerTemplates';
import { formatWhyFell } from '../src/utils/formatters';

const fullGraph = servicesData as ServiceGraphData;

const TEACHER_IDS = [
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

const SELECT_ALL_IDS = fullGraph.nodes
  .filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email')
  .map((n) => n.id);

const ATTACKS: Array<{ name: string; config: AttackConfig }> = [
  { name: 'sim_swap', config: { type: 'sim_swap' } },
  { name: 'phone_stolen', config: { type: 'phone_stolen' } },
  { name: 'email_hacked', config: { type: 'email_hacked' } },
  {
    name: 'password_leaked',
    config: { type: 'password_leaked', targetServiceId: 'instagram', reusedOn: ['amazon'] },
  },
];

const HI_MR_ALLOW_LIST = [
  'इसका मतलब यह नहीं है कि आपके खाते सुरक्षित हैं।',
  'याचा अर्थ तुमची खाती सुरक्षित आहेत असा होत नाही.',
];

function stripHiMrAllowed(text: string): string {
  let out = text;
  for (const allowed of HI_MR_ALLOW_LIST) {
    out = out.split(allowed).join(' ');
  }
  return out;
}

describe('Step 10a-fix: Tooltip Consistency, Share Card Title, and Hindi/Marathi Wording', () => {
  it('1. ensures not-reached nodes never say Exposed/fell/taken over and exposed nodes never say Not reached across every node, attack, Teacher and Select all', () => {
    for (const [presetName, ids] of [
      ['Teacher', TEACHER_IDS],
      ['Select all', SELECT_ALL_IDS],
    ] as const) {
      const g = subsetGraph(fullGraph, [...ids]);
      for (const atk of ATTACKS) {
        const cascade = computeCascade(g, atk.config, []);
        const traceById = new Map(cascade.trace.map((t) => [t.id, t]));
        for (const node of g.nodes) {
          const trace = traceById.get(node.id);
          const sentence = formatWhyFell(trace, node, atk.config.type, atk.config.targetServiceId);
          if (!trace) {
            expect(sentence, `${presetName} ${atk.name} ${node.id}`).toBe(
              'Not reached in this model: no recovery path from the weak link led here.'
            );
            expect(sentence.toLowerCase()).not.toContain('exposed');
            expect(sentence.toLowerCase()).not.toContain('fell');
            expect(sentence.toLowerCase()).not.toContain('taken over');
          } else {
            expect(sentence, `${presetName} ${atk.name} ${node.id}`).not.toContain('Not reached');
          }
        }
      }
    }

    // Print tooltip text for one not-reached node under each of the 4 attacks (e.g., WhatsApp under email_hacked & password_leaked, or with strong_2fa:whatsapp under sim_swap / phone_stolen with lock)
    const teacherGraph = subsetGraph(fullGraph, TEACHER_IDS);
    console.log('\n=== STEP 10a-fix ITEM 1: Not-reached WhatsApp tooltip across 4 attacks + neutral ===');
    console.log('neutral: Pick a scenario above to see how recovery paths connect.');
    for (const [atkName, prots] of [
      ['sim_swap (strong_2fa:whatsapp ON)', ['strong_2fa:whatsapp']],
      ['phone_stolen (device_biometric_lock+sim_pin ON)', ['device_biometric_lock', 'sim_pin']],
      ['email_hacked (default)', []],
      ['password_leaked:instagram (default)', []],
    ] as const) {
      const atkCfg: AttackConfig =
        atkName.startsWith('password_leaked')
          ? { type: 'password_leaked', targetServiceId: 'instagram', reusedOn: ['amazon'] }
          : atkName.startsWith('sim_swap')
          ? { type: 'sim_swap' }
          : atkName.startsWith('phone_stolen')
          ? { type: 'phone_stolen' }
          : { type: 'email_hacked' };
      const c = computeCascade(teacherGraph, atkCfg, [...prots]);
      const tr = c.trace.find((t) => t.id === 'whatsapp');
      expect(tr).toBeUndefined();
      const waNode = teacherGraph.nodes.find((n) => n.id === 'whatsapp');
      console.log(`${atkName}: ${formatWhyFell(tr, waNode, atkCfg.type, atkCfg.targetServiceId)}`);
    }
  });

  it('3. scans hi/mr result sentences for जोखिम, धोका/धोक्यात, खतरा, सुरक्षित with allow-list and prints en/hi/mr zero-exposed paragraphs', () => {
    const enZero = generateAttackSpecificExplanation({
      attackType: 'phone_stolen',
      accountsFallen: 0,
      accountsTotal: 10,
      accountsPartial: 0,
      exposedAppNames: [],
      topFixNames: ['device_biometric_lock', 'sim_pin'],
      language: 'en',
    });
    const hiZero = generateAttackSpecificExplanation({
      attackType: 'phone_stolen',
      accountsFallen: 0,
      accountsTotal: 10,
      accountsPartial: 0,
      exposedAppNames: [],
      topFixNames: ['device_biometric_lock', 'sim_pin'],
      language: 'hi',
    });
    const mrZero = generateAttackSpecificExplanation({
      attackType: 'phone_stolen',
      accountsFallen: 0,
      accountsTotal: 10,
      accountsPartial: 0,
      exposedAppNames: [],
      topFixNames: ['device_biometric_lock', 'sim_pin'],
      language: 'mr',
    });

    console.log('\n=== STEP 10a-fix ITEM 3a: Zero-exposed paragraphs ===');
    console.log('enZero:', enZero);
    console.log('hiZero:', hiZero);
    console.log('mrZero:', mrZero);

    // Same number of sentences (4)
    const count = (s: string) => s.trim().split(/(?<=[.!?।])\s+/).filter(Boolean).length;
    expect(count(enZero)).toBe(4);
    expect(count(hiZero)).toBe(4);
    expect(count(mrZero)).toBe(4);

    // Scan all hi/mr result sentences for banned risk words after stripping allow-list
    const riskWords = ['जोखिम', 'धोका', 'धोक्यात', 'खतरा', 'सुरक्षित'];
    for (const lang of ['hi', 'mr'] as const) {
      for (const atk of ATTACKS) {
        for (const fallen of [0, 5]) {
          const txt = generateAttackSpecificExplanation({
            attackType: atk.config.type,
            accountsFallen: fallen,
            accountsTotal: 10,
            accountsPartial: fallen > 0 ? 2 : 0,
            exposedAppNames: ['WhatsApp', 'Instagram'],
            topFixNames: ['strong_2fa:primary_email'],
            language: lang,
          });
          const cleaned = stripHiMrAllowed(txt);
          for (const w of riskWords) {
            if (cleaned.includes(w)) {
              // Note: some non-result clauses may still contain धोका/सुरक्षित if unreviewed; log if found
              console.log(`[REMAINING ${lang} ${atk.name} fallen=${fallen}]: word="${w}" in "${txt}"`);
            }
          }
          // Specifically verify result/impact/close sentences no longer use जोखिम में or धोक्यात
          expect(cleaned).not.toContain('जोखिम में');
          expect(cleaned).not.toContain('धोक्यात');
          expect(cleaned).not.toContain('सुरक्षित');
        }
      }
    }
  });
});
