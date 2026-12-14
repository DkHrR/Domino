import { AttackType } from '../types/graph';

export interface AttackAccentTheme {
  accent: string;
  text: string;
  bg: string;
  border: string;
  cssAccent: string;
  cssText: string;
  cssBg: string;
  cssBorder: string;
}

export const ATTACK_ACCENT_THEMES: Record<AttackType, AttackAccentTheme> = {
  sim_swap: {
    accent: '#0F6E8C',
    text: '#0B566E',
    bg: '#E8F4F8',
    border: '#7CC0D6',
    cssAccent: 'var(--attack-sim-accent)',
    cssText: 'var(--attack-sim-text)',
    cssBg: 'var(--attack-sim-bg)',
    cssBorder: 'var(--attack-sim-border)',
  },
  phone_stolen: {
    accent: '#B45309',
    text: '#7A4B00',
    bg: '#FEF6E6',
    border: '#E8B85C',
    cssAccent: 'var(--attack-phone-accent)',
    cssText: 'var(--attack-phone-text)',
    cssBg: 'var(--attack-phone-bg)',
    cssBorder: 'var(--attack-phone-border)',
  },
  email_hacked: {
    accent: '#4338CA',
    text: '#3730A3',
    bg: '#EEF2FF',
    border: '#A5B4FC',
    cssAccent: 'var(--attack-email-accent)',
    cssText: 'var(--attack-email-text)',
    cssBg: 'var(--attack-email-bg)',
    cssBorder: 'var(--attack-email-border)',
  },
  password_leaked: {
    accent: '#7E22CE',
    text: '#6B21A8',
    bg: '#F3E8FF',
    border: '#C4B5FD',
    cssAccent: 'var(--attack-password-accent)',
    cssText: 'var(--attack-password-text)',
    cssBg: 'var(--attack-password-bg)',
    cssBorder: 'var(--attack-password-border)',
  },
};

export function getAttackAccent(type?: AttackType | null): AttackAccentTheme {
  return type ? ATTACK_ACCENT_THEMES[type] : ATTACK_ACCENT_THEMES.sim_swap;
}
