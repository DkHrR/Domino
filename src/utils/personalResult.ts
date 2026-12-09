import { computeCascade, rankBundles, rankFixes } from '../engine/cascade';
import { getHumanProtectionLabel } from '../engine/explainerTemplates';
import {
  AttackConfig,
  AttackType,
  ProtectionMetadata,
  ServiceGraphData,
  ServiceNode,
} from '../types/graph';
import { buildDefaultPasswordLeakedConfig } from '../components/AttackBar';

export type PersonalAnswer = 'yes' | 'no' | 'not_sure';

export interface PersonalQuestionSpec {
  id:
    | 'sim_pin'
    | 'device_biometric_lock'
    | 'strong_2fa_primary_email'
    | 'separate_recovery_email_primary'
    | 'unique_passwords';
  prompt: string;
  protectionType:
    | 'sim_pin'
    | 'device_biometric_lock'
    | 'strong_2fa:primary_email'
    | 'separate_recovery_email:primary_email'
    | 'unique_password';
}

export const PERSONAL_QUESTIONS: PersonalQuestionSpec[] = [
  {
    id: 'sim_pin',
    prompt: 'Is a SIM PIN set on your phone?',
    protectionType: 'sim_pin',
  },
  {
    id: 'device_biometric_lock',
    prompt: 'Is your phone screen locked with fingerprint, face, or PIN?',
    protectionType: 'device_biometric_lock',
  },
  {
    id: 'strong_2fa_primary_email',
    prompt: 'Is two-step verification turned on for your main email?',
    protectionType: 'strong_2fa:primary_email',
  },
  {
    id: 'separate_recovery_email_primary',
    prompt: 'Does your main email use a different recovery email?',
    protectionType: 'separate_recovery_email:primary_email',
  },
  {
    id: 'unique_passwords',
    prompt: 'Do you use different passwords on your apps?',
    protectionType: 'unique_password',
  },
];

export function getProtectionIdsForQuestion(
  question: PersonalQuestionSpec,
  allProtections: ProtectionMetadata[]
): string[] {
  if (question.protectionType === 'unique_password') {
    return allProtections
      .filter((p) => p.type === 'unique_password')
      .map((p) => p.id);
  }
  return allProtections
    .filter((p) => p.id === question.protectionType)
    .map((p) => p.id);
}

const ATTACK_LABELS: Record<AttackType, string> = {
  sim_swap: 'Sim swap',
  phone_stolen: 'Stolen phone',
  email_hacked: 'Breached email',
  password_leaked: 'Leaked password',
};

function formatAttackList(types: AttackType[]): string {
  const labels = types.map((t) => ATTACK_LABELS[t]);
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

export interface PersonalFixItem {
  name: string;
  reduction: number;
  text: string;
}

export interface PersonalResultSummary {
  weakestAttacks: AttackConfig[];
  primaryWeakestAttack: AttackConfig;
  maxFallen: number;
  accountsTotal: number;
  weakestLinkSentence: string;
  top3Fixes: PersonalFixItem[];
  honestyLine: string;
}

function formatFixText(name: string, reduction: number): string {
  const unit = reduction === 1 ? 'account' : 'accounts';
  return `${name}, ${reduction} fewer ${unit} exposed in this model`;
}

export function computePersonalResult(
  graph: ServiceGraphData,
  selectedNodes: ServiceNode[],
  enabledProtections: Set<string>
): PersonalResultSummary {
  const candidates: AttackConfig[] = [
    { type: 'sim_swap' },
    { type: 'phone_stolen' },
    { type: 'email_hacked' },
    buildDefaultPasswordLeakedConfig(selectedNodes),
  ];

  const evaluated = candidates.map((cfg) => ({
    cfg,
    cascade: computeCascade(graph, cfg, enabledProtections),
  }));

  let maxFallen = -1;
  for (const item of evaluated) {
    if (item.cascade.blastRadius.accountsFallen > maxFallen) {
      maxFallen = item.cascade.blastRadius.accountsFallen;
    }
  }

  const tied = evaluated.filter(
    (item) => item.cascade.blastRadius.accountsFallen === maxFallen
  );
  const weakestAttacks = tied.map((item) => item.cfg);
  const primaryWeakestAttack = weakestAttacks[0];
  const accountsTotal = tied[0]?.cascade.blastRadius.accountsTotal ?? 0;

  const weakestLinkSentence = `${formatAttackList(
    weakestAttacks.map((a) => a.type)
  )}: ${maxFallen} of your ${accountsTotal} accounts exposed`;

  const computeAccountsSaved = (protIds: string[]): number => {
    const combined = new Set(enabledProtections);
    for (const id of protIds) combined.add(id);
    const after = computeCascade(
      graph,
      primaryWeakestAttack,
      combined
    ).blastRadius.accountsFallen;
    return Math.max(0, maxFallen - after);
  };

  const rankedBundles = rankBundles(
    graph,
    primaryWeakestAttack,
    Array.from(enabledProtections)
  );
  const top3Fixes: PersonalFixItem[] = rankedBundles
    .map((b) => ({
      name: b.label,
      reduction: computeAccountsSaved(b.protections),
    }))
    .filter((b) => b.reduction > 0)
    .sort((a, b) => b.reduction - a.reduction)
    .slice(0, 3)
    .map((b) => ({
      name: b.name,
      reduction: b.reduction,
      text: formatFixText(b.name, b.reduction),
    }));

  if (top3Fixes.length < 3) {
    const serviceNamesById: Record<string, string> = {};
    for (const n of graph.nodes) {
      serviceNamesById[n.id] = n.name;
    }
    const singleRanked = rankFixes(
      graph,
      primaryWeakestAttack,
      Array.from(enabledProtections)
    ).ranked;
    const seen = new Set(top3Fixes.map((f) => f.name));
    const singleCandidates: PersonalFixItem[] = [];
    for (const item of singleRanked) {
      const saved = computeAccountsSaved([item.protection]);
      if (saved <= 0) continue;
      const label = getHumanProtectionLabel(item.protection, 'en', serviceNamesById);
      if (seen.has(label)) continue;
      seen.add(label);
      singleCandidates.push({
        name: label,
        reduction: saved,
        text: formatFixText(label, saved),
      });
    }
    singleCandidates.sort((a, b) => b.reduction - a.reduction);
    for (const c of singleCandidates) {
      if (top3Fixes.length >= 3) break;
      top3Fixes.push(c);
    }
  }

  return {
    weakestAttacks,
    primaryWeakestAttack,
    maxFallen,
    accountsTotal,
    weakestLinkSentence,
    top3Fixes,
    honestyLine: 'A teaching model, not a score of how likely an attack is.',
  };
}
