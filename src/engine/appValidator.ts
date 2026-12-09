import { z } from 'zod';
import type { ResetMechanism, ProtectionType } from '../types/graph';

export const ALLOWED_CATEGORIES = [
  'financial',
  'identity',
  'communication',
  'social',
  'commerce',
  'transport',
  'work',
  'entertainment',
  'core',
] as const;

export type ServiceCategory = typeof ALLOWED_CATEGORIES[number];

export const ALLOWED_PROTECTIONS = [
  'strong_2fa',
  'separate_recovery_email',
  'upi_daily_limit',
] as const;


export interface ValidatedAppDraft {
  id: string;
  name: string;
  category: ServiceCategory;
  resetVia: ResetMechanism[];
  supportedProtections: ProtectionType[];
  secondSecret: boolean;
  loggedInOnPhone: boolean;
  verified: false;
  source: 'ai' | 'manual';
}

interface ValidationResult {
  success: boolean;
  data?: ValidatedAppDraft;
  error?: string;
}

/**
 * Sanitizes an app name into a clean, safe graph ID.
 */
function sanitizeAppId(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'custom_app';
}

/**
 * Validates an AI-generated app draft against our strict vocabulary and existing graph topology.
 * Strips unexpected top-level keys and rejects out-of-vocabulary values or dangling other_account IDs.
 */
export function validateAppDraft(
  rawInput: unknown,
  existingNodeIds: string[]
): ValidationResult {
  const existingSet = new Set(existingNodeIds);

  const baseSchema = z
    .object({
      id: z.string().optional(),
      name: z.string().min(1).max(60),
      category: z.enum(ALLOWED_CATEGORIES),
      resetVia: z.array(z.string()),
      supportedProtections: z.array(z.string()).default([]),
      secondSecret: z.boolean().default(false),
      loggedInOnPhone: z.boolean().default(true),
      source: z.enum(['ai', 'manual']).default('ai'),
    })
    .strip(); // Explicitly strips extra/unexpected fields

  const parseResult = baseSchema.safeParse(rawInput);
  if (!parseResult.success) {
    return {
      success: false,
      error: "Couldn't estimate this app",
    };
  }

  const {
    name,
    category,
    resetVia,
    supportedProtections,
    secondSecret,
    loggedInOnPhone,
    source,
  } = parseResult.data;

  const id = parseResult.data.id
    ? sanitizeAppId(parseResult.data.id)
    : sanitizeAppId(name);

  // Check collision against existing graph IDs
  if (
    existingSet.has(id) ||
    existingNodeIds.some((existing) => existing.toLowerCase() === id.toLowerCase())
  ) {
    return {
      success: false,
      error: 'Already in your list',
    };
  }

  // Validate resetVia strictly against vocabulary:
  // Must be 'phone_otp', 'email_link', or 'other_account:<existing_node_id>'
  const sanitizedResetVia: string[] = [];
  for (const item of resetVia) {
    if (item === 'phone_otp' || item === 'email_link') {
      if (!sanitizedResetVia.includes(item)) sanitizedResetVia.push(item);
    } else if (item.startsWith('other_account:')) {
      const targetId = item.slice('other_account:'.length);
      if (!existingSet.has(targetId)) {
        // Unknown other_account ID - reject
        return {
          success: false,
          error: "Couldn't estimate this app",
        };
      }
      if (!sanitizedResetVia.includes(item)) sanitizedResetVia.push(item);
    } else {
      // Out of vocabulary value
      return {
        success: false,
        error: "Couldn't estimate this app",
      };
    }
  }

  // At least one recovery method required
  if (sanitizedResetVia.length === 0) {
    return {
      success: false,
      error: 'At least one recovery method is required',
    };
  }

  // Validate supportedProtections strictly against ALLOWED_PROTECTIONS
  const sanitizedProtections: string[] = [];
  for (const p of supportedProtections) {
    if (ALLOWED_PROTECTIONS.includes(p as any)) {
      if (!sanitizedProtections.includes(p)) sanitizedProtections.push(p);
    } else {
      // Out of vocabulary protection
      return {
        success: false,
        error: "Couldn't estimate this app",
      };
    }
  }

  return {
    success: true,
    data: {
      id,
      name: name.trim(),
      category,
      resetVia: sanitizedResetVia as ResetMechanism[],
      supportedProtections: sanitizedProtections as ProtectionType[],
      secondSecret: Boolean(secondSecret),
      loggedInOnPhone: Boolean(loggedInOnPhone),
      verified: false,
      source: source === 'manual' ? 'manual' : 'ai',
    },
  };
}
