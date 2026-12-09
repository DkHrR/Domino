import { describe, it, expect } from 'vitest';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { makeEmergencyOrder } from '../src/engine/cascade';

const fullGraph = servicesData as ServiceGraphData;

describe('Step 9 Part A: Honest, Non-Boilerplate Emergency Action Text', () => {
  it('uses updated concise REPORT wording when a financial app is exposed', () => {
    const teacherSubset = subsetGraph(fullGraph, [
      'whatsapp',
      'google_classroom',
      'google_meet',
      'zoom',
      'phonepe',
      'google_pay',
      'digilocker',
      'amazon',
      'instagram',
    ]);
    const order = makeEmergencyOrder(teacherSubset, { type: 'phone_stolen' });
    const report = order.find((s) => s.kind === 'REPORT');
    expect(report).toBeDefined();
    expect(report?.instruction).toBe(
      'If money has left any account, call 1930 and your bank straight away. A fast report gives the best chance to freeze the transfer.'
    );
    expect(report?.stepsVerified).toBe(false);
  });

  it('uses Gmail-linked wording for google_classroom and google_meet and non-invented generic wording for zoom, diksha, school_portal, microsoft_teams, and custom apps', () => {
    const graphWithCustom: ServiceGraphData = {
      nodes: [
        ...fullGraph.nodes,
        {
          id: 'custom_erp',
          name: 'Custom ERP',
          category: 'work',
          resetVia: ['email_link'],
          supportedProtections: [],
          loggedInOnPhone: true,
          secondSecret: false,
          verified: false,
          source: 'manual',
        },
      ],
    };

    const order = makeEmergencyOrder(graphWithCustom, { type: 'phone_stolen' });

    for (const id of ['google_classroom', 'google_meet']) {
      const step = order.find((s) => s.targetId === id);
      expect(step?.instruction).toBe(
        "This app uses your Google account, so the Gmail step covers it. Afterwards, check your classes and recent meetings for anything you don't recognise."
      );
      expect(step?.stepsVerified).toBe(false);
    }

    for (const id of ['zoom', 'diksha', 'school_portal', 'microsoft_teams', 'custom_erp']) {
      const step = order.find((s) => s.targetId === id);
      expect(step?.instruction).toBe(
        'Change the password and sign out other devices if the app offers it.'
      );
      expect(step?.stepsVerified).toBe(false);
    }
  });
});
