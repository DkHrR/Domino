import { ProtectionAvailability } from './graph';

interface FinancialExposure {
  atRiskFinancialAccounts: string[];
  isHighRisk: boolean;
  mitigatedByUpiLimit: boolean;
}

export interface CascadeTraceItem {
  id: string;
  wave: number;
  via: 'root' | 'phone_otp' | 'email_link' | `other_account:${string}` | 'unlocked_device' | 'password_reuse' | string;
}

export interface CascadeResult {
  waves: string[][];
  fallen: string[];          // IDs of all exposed/fallen nodes
  exposed: string[];         // User-facing alias for fallen
  partial: string[];         // Subset of fallen nodes that require a second secret (e.g. UPI PIN/MPIN)
  openRootPaths: string[];   // Attacker root entry vectors still open (e.g. unlocked_device, sim_extraction, sim_duplicate)
  trace: CascadeTraceItem[]; // Explanatory trace of why and in which wave each node fell
  blastRadius: {
    fallen: number;
    exposed: number;         // User-facing alias
    takeover: number;        // Fallen accounts where OTP/access alone allows full control
    partial: number;         // Fallen accounts where second secret mitigates complete control
    accountsFallen: number;  // Fallen accounts excluding phone_number (SIM is attack surface, not user account)
    accountsTotal: number;   // Total services/accounts excluding phone_number
    accountsTakeover: number; // Fallen accounts excluding phone_number with full takeover
    accountsPartial: number;  // Fallen accounts excluding phone_number where second secret mitigates control
    total: number;
  };
  financialExposure: FinancialExposure;
}

export interface ProtectionBundle {
  id: string;
  label: string;
  protections: string[];
  reduction: number;
  newFallenCount: number;
}

export interface RankedProtection {
  protection: string;
  reduction: number;         // Primary sort: reduction in fallen count
  pathsCut: number;          // Secondary sort: number of active recovery paths cut
  newFallenCount: number;
  description: string;
  availability: ProtectionAvailability;
}

export interface RankFixesOptions {
  includeUncertain?: boolean;
}

export interface RankFixesResult {
  ranked: RankedProtection[];
  greedySequence: string[];  // Step-by-step sequence of protections applied greedily
}

type UrgencyTier = 'critical_financial' | 'root_containment' | 'wave_dependent';

export interface EmergencyAction {
  step: number;
  targetId: string;
  name: string;
  category: string;
  tier: UrgencyTier;
  kind?: 'ACCOUNT' | 'DEVICE' | 'REPORT'; // 'ACCOUNT' for standard services; 'DEVICE' for physical handset; 'REPORT' for cybercrime helpline reporting
  instruction: string;
  rationale: string;
  stepsVerified: false;
  note: "Steps change often; check each app's help page.";
}
