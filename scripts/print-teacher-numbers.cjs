const esbuild = require('esbuild');

const code = `
import servicesData from './src/data/services.json';
import { subsetGraph, getAllAvailableProtections } from './src/engine/graph';
import { computeCascade, rankFixes, rankBundles } from './src/engine/cascade';

const TEACHER_IDS = [
  'whatsapp', 'google_classroom', 'google_meet', 'zoom', 'school_portal',
  'phonepe', 'google_pay', 'digilocker', 'amazon', 'instagram',
];

const teacherGraph = subsetGraph(servicesData, TEACHER_IDS);
const verifiedProtections = getAllAvailableProtections(teacherGraph)
  .filter((p) => p.availability === 'verified-available' && p.type !== 'upi_daily_limit')
  .map((p) => p.id);

const attacks = [
  { label: 'sim_swap', config: { type: 'sim_swap' } },
  { label: 'phone_stolen', config: { type: 'phone_stolen' } },
  { label: 'email_hacked', config: { type: 'email_hacked' } },
  {
    label: 'password_leaked (leaked=instagram, reusedOn=[amazon, zoom, school_portal])',
    config: { type: 'password_leaked', targetServiceId: 'instagram', reusedOn: ['amazon', 'zoom', 'school_portal'] },
  },
];

for (const { label, config } of attacks) {
  const baseline = computeCascade(teacherGraph, config, []);
  const floor = computeCascade(teacherGraph, config, verifiedProtections);
  const { greedySequence } = rankFixes(teacherGraph, config, []);
  const bundles = rankBundles(teacherGraph, config, []);

  console.log('=== ATTACK: ' + label + ' ===');
  console.log('wave sizes: ' + JSON.stringify(baseline.waves.map((w) => w.length)));
  console.log('accountsFallen/Total/Takeover/Partial: ' + [
    baseline.blastRadius.accountsFallen,
    baseline.blastRadius.accountsTotal,
    baseline.blastRadius.accountsTakeover,
    baseline.blastRadius.accountsPartial,
  ].join('/'));
  console.log('floor count: ' + floor.blastRadius.fallen);
  console.log('floor list with trace via:');
  for (const id of floor.fallen) {
    const tr = floor.trace.find((t) => t.id === id);
    console.log('  - ' + id + ' (via: ' + (tr ? tr.via : 'unknown') + ', wave: ' + (tr ? tr.wave : '?') + ')');
  }
  console.log('top 3 of greedySequence: ' + JSON.stringify(greedySequence.slice(0, 3)));
  console.log('rankBundles:');
  for (const b of bundles) {
    console.log('  - ' + b.id + ' (' + b.label + '): reduction=' + b.reduction + ', newFallenCount=' + b.newFallenCount + ', protections=' + JSON.stringify(b.protections));
  }
  console.log('');
}
`;

const out = esbuild.buildSync({
  stdin: { contents: code, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
});
eval(out.outputFiles[0].text);
