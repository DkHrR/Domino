/**
 * Core types for the Domino graph, service nodes, attack models, and protection primitives.
 *
 * NOTE ON TERMINOLOGY:
 * In user-facing text and displays, the compromised state is termed "exposed".
 * "Exposed" (internally tracked as "fallen") indicates that an attacker has gained the
 * capability to access, take over, or reset credentials via compromised recovery pathways.
 * It does NOT denote that monetary funds have been stolen or data permanently destroyed.
 */

export type ResetMechanism =
  | 'phone_otp'
  | 'email_link'
  | `other_account:${string}`;

export type ServiceCategory =
  | 'core'
  | 'identity'
  | 'communication'
  | 'financial'
  | 'social'
  | 'commerce'
  | 'transport'
  | 'work'
  | 'entertainment';

export type ProtectionType =
  | 'strong_2fa'                // Non-SMS 2FA: TOTP authenticator, app PIN, passkey, cloud password
  | 'sim_pin'                   // Carrier SIM lock PIN (physical stolen phone defense only)
  | 'carrier_swap_protection'   // Carrier port-out/duplicate freeze (sim_swap only)
  | 'separate_recovery_email'   // Secondary unlinked recovery mailbox
  | 'device_biometric_lock'     // Global device passcode/biometrics (blocks logged-in apps on stolen device)
  | 'upi_daily_limit'           // Financial impact limiter (does not stop account takeover)
  | 'unique_password';          // Using unique password per account (mitigates credential reuse)

export type ProtectionAvailability = 'verified-available' | 'uncertain';

export interface ProtectionMetadata {
  id: string;                   // e.g. "device_biometric_lock" or "strong_2fa:whatsapp"
  type: ProtectionType;
  targetNodeId?: string;        // undefined for global protections
  label: string;
  sentenceName: string;
  description: string;
  availability: ProtectionAvailability;
  isGlobal: boolean;
}

export interface ConditionalResetPath {
  mechanism: ResetMechanism;
  activeWhenProtectionOn: string;
  requiresAlsoFallen?: string;
  blockedByProtection?: string;
}

export type SchoolGoogleMode = 'personal_gmail' | 'school_account';
export type SchoolRecoveryMode = 'admin_only' | 'phone' | 'email' | 'not_sure';
export type WhatsAppRecoveryMode = 'other_or_none' | 'main_email' | 'not_sure';

export interface ProfileSettings {
  schoolGoogleMode: SchoolGoogleMode;
  schoolRecovery: SchoolRecoveryMode;
  whatsappRecovery: WhatsAppRecoveryMode;
}

export interface ServiceNode {
  id: string;
  name: string;
  category: ServiceCategory;
  aliases?: string[];
  resetVia: ResetMechanism[];
  conditionalResetVia?: ConditionalResetPath[];
  supportedProtections: ProtectionType[];
  loggedInOnPhone: boolean;
  usesPassword?: boolean;       // False for code/PIN/biometric-only apps (omitted/true means password sign-in)
  secondSecret?: boolean;       // True if an OTP alone is likely insufficient (e.g. UPI PIN, MPIN)
  verified: false;
  sourceNote?: string;
  source?: 'ai' | 'built-in' | 'manual';
}

export interface ServiceGraphData {
  nodes: ServiceNode[];
}

export type AttackType = 'sim_swap' | 'phone_stolen' | 'email_hacked' | 'password_leaked';

export interface AttackConfig {
  type: AttackType;
  targetServiceId?: string;     // used when type === 'password_leaked'
  reusedOn?: string[];          // list of service IDs sharing the leaked password
}

export interface EmergencyContact {
  name: string;
  value: string;
  verified: boolean;
  verifiedOn?: string;
  source?: string;
}

export interface EmergencyContactsMap {
  national_cybercrime_helpline: EmergencyContact;
  cybercrime_portal: EmergencyContact;
  phone_block_portal: EmergencyContact;
  bank_helpline_note: EmergencyContact;
}

export type VerificationCheckLevel = 'verified' | 'partial' | 'estimate';

export interface VerificationEntry {
  checkLevel: VerificationCheckLevel;
  sources: string[];
  confirmed: string[];
  notConfirmed: string[];
}

export interface VerificationData {
  checkedOn: string;
  note?: string;
  entries: Record<string, VerificationEntry>;
}
