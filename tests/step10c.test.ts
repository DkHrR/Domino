import React from 'react';
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import { AttackConfig, ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade } from '../src/engine/cascade';
import { applyProfileToGraph } from '../src/engine/profileGraph';
import { formatWhyFell } from '../src/utils/formatters';
import { CascadeHeader } from '../src/components/CascadeHeader';

const fullGraph = servicesData as ServiceGraphData;

const TEACHER_IDS = [
  'whatsapp',
  'instagram',
  'phonepe',
  'google_pay',
  'digilocker',
  'amazon',
  'google_classroom',
  'google_meet',
  'zoom',
];

const SELECT_ALL_IDS = fullGraph.nodes
  .filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email' && n.id !== 'school_google_account')
  .map((n) => n.id);

describe('Step 10c: Wave numbers, CSV template coverage, and Doors label', () => {
  it('1. prints requested tooltips and verifies every fallen node Wave N equals trace.wave (Teacher & Select all, all 4 attacks)', () => {
    const teacherSchoolPhone = applyProfileToGraph(fullGraph, TEACHER_IDS, {
      schoolGoogleMode: 'school_account',
      schoolRecovery: 'phone',
      whatsappRecovery: 'other_or_none',
    });
    const teacherSchoolEmail = applyProfileToGraph(fullGraph, TEACHER_IDS, {
      schoolGoogleMode: 'school_account',
      schoolRecovery: 'email',
      whatsappRecovery: 'other_or_none',
    });
    const teacherPersonal = applyProfileToGraph(fullGraph, TEACHER_IDS, {
      schoolGoogleMode: 'personal_gmail',
      schoolRecovery: 'admin_only',
      whatsappRecovery: 'other_or_none',
    });
    const teacherWaMain = applyProfileToGraph(fullGraph, TEACHER_IDS, {
      schoolGoogleMode: 'personal_gmail',
      schoolRecovery: 'admin_only',
      whatsappRecovery: 'main_email',
    });

    const getTip = (graph: ServiceGraphData, atk: AttackConfig, prots: string[], nodeId: string) => {
      const cascade = computeCascade(graph, atk, prots);
      const tr = cascade.trace.find((t) => t.id === nodeId);
      const node = graph.nodes.find((n) => n.id === nodeId);
      const targetName = atk.targetServiceId
        ? (graph.nodes.find((n) => n.id === atk.targetServiceId)?.name ?? atk.targetServiceId)
        : undefined;
      return formatWhyFell(tr, node, atk.type, targetName, new Set(prots));
    };

    console.log('\n=== STEP 10c ITEM 1: Requested Wave Tooltips ===');
    console.log('Teacher + sim_swap, school=phone, Classroom ->', getTip(teacherSchoolPhone, { type: 'sim_swap' }, [], 'google_classroom'));
    console.log(
      'Teacher + sim_swap, WhatsApp 2FA ON + main_email, WhatsApp ->',
      getTip(teacherWaMain, { type: 'sim_swap' }, ['strong_2fa:whatsapp'], 'whatsapp')
    );
    console.log('Teacher + email_hacked, Classroom (personal Gmail) ->', getTip(teacherPersonal, { type: 'email_hacked' }, [], 'google_classroom'));
    console.log('Teacher + email_hacked, Classroom (school=email) ->', getTip(teacherSchoolEmail, { type: 'email_hacked' }, [], 'google_classroom'));

    const graphs: Array<[string, ServiceGraphData]> = [
      ['Teacher (personal)', teacherPersonal],
      ['Teacher (school=phone)', teacherSchoolPhone],
      ['Teacher (wa=main_email)', teacherWaMain],
      ['Select all (personal)', applyProfileToGraph(fullGraph, SELECT_ALL_IDS, { schoolGoogleMode: 'personal_gmail', schoolRecovery: 'admin_only', whatsappRecovery: 'other_or_none' })],
      ['Select all (school=phone)', applyProfileToGraph(fullGraph, SELECT_ALL_IDS, { schoolGoogleMode: 'school_account', schoolRecovery: 'phone', whatsappRecovery: 'other_or_none' })],
    ];
    const attacks: AttackConfig[] = [
      { type: 'sim_swap' },
      { type: 'phone_stolen' },
      { type: 'email_hacked' },
      { type: 'password_leaked', targetServiceId: 'instagram', reusedOn: ['amazon', 'zoom', 'google_classroom'] },
    ];

    for (const [label, g] of graphs) {
      for (const atk of attacks) {
        const cascade = computeCascade(g, atk, []);
        for (const tr of cascade.trace) {
          const node = g.nodes.find((n) => n.id === tr.id);
          const targetName = atk.targetServiceId
            ? (g.nodes.find((n) => n.id === atk.targetServiceId)?.name ?? atk.targetServiceId)
            : undefined;
          const tip = formatWhyFell(tr, node, atk.type, targetName, new Set());
          const stepMatches = [...tip.matchAll(/(\d+) steps? from the weak link/g)];
          for (const m of stepMatches) {
            expect(Number(m[1]), `${label} ${atk.type} ${tr.id}: "${tip}"`).toBe(tr.wave);
          }
        }
      }
    }
  });

  it('2. verifies every hi/mr string literal in explainerTemplates.ts appears in docs/translation_review.csv and fails if one is missing', () => {
    const srcPath = path.resolve(__dirname, '../src/engine/explainerTemplates.ts');
    const csvPath = path.resolve(__dirname, '../docs/translation_review.csv');
    const src = fs.readFileSync(srcPath, 'utf8');
    const csv = fs.readFileSync(csvPath, 'utf8');

    // Extract every string/template literal fragment containing Devanagari using TypeScript's AST
    const sf = ts.createSourceFile(srcPath, src, ts.ScriptTarget.Latest, true);
    const devanagariLiterals = new Set<string>();
    const addIfDevanagari = (text: string) => {
      const trimmed = text.trim();
      if (/[\u0900-\u097F]/.test(trimmed)) {
        devanagariLiterals.add(trimmed);
      }
    };
    const walk = (node: ts.Node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        addIfDevanagari(node.text);
      } else if (ts.isTemplateExpression(node)) {
        addIfDevanagari(node.head.text);
        for (const span of node.templateSpans) {
          addIfDevanagari(span.literal.text);
        }
      }
      ts.forEachChild(node, walk);
    };
    walk(sf);

    expect(devanagariLiterals.size).toBeGreaterThan(20);
    const csvLines = csv.trim().split(/\r?\n/).slice(1);
    console.log(
      `\n=== STEP 11 ITEM 3: Devanagari literals in explainerTemplates.ts = ${devanagariLiterals.size}, CSV data rows = ${csvLines.length} ===`
    );

    const checkAllPresent = (csvContent: string) => {
      const missing: string[] = [];
      for (const frag of devanagariLiterals) {
        if (!csvContent.includes(frag)) missing.push(frag);
      }
      return missing;
    };

    expect(checkAllPresent(csv)).toEqual([]);

    // Prove the check fails if one string is removed from the CSV
    const firstFrag = Array.from(devanagariLiterals)[0];
    const damagedCsv = csv.replaceAll(firstFrag, '__REMOVED__');
    expect(checkAllPresent(damagedCsv).length).toBeGreaterThan(0);
  });

  it('6. renders explicit Doors label "Entry points closed: X of Y" on phone_stolen', () => {
    const tGraph = subsetGraph(fullGraph, ['whatsapp', 'instagram', 'phonepe']);
    const chHtml = renderToStaticMarkup(
      React.createElement(CascadeHeader, {
        cascade: computeCascade(tGraph, { type: 'phone_stolen' }, ['device_biometric_lock']),
        attack: { type: 'phone_stolen' },
        enabledProtections: new Set(['device_biometric_lock']),
        aiMode: false,
        graph: tGraph,
      })
    );
    expect(chHtml).toContain('Entry points closed:');
    expect(chHtml).toContain('1 of 2');
    expect(chHtml).not.toContain('Doors ');
  });
});
