import {
  ProfileSettings,
  ResetMechanism,
  ServiceGraphData,
  ServiceNode,
} from '../types/graph';

export const DEFAULT_PROFILE_SETTINGS: ProfileSettings = {
  schoolGoogleMode: 'personal_gmail',
  schoolRecovery: 'admin_only',
  whatsappRecovery: 'other_or_none',
};

/**
 * Resets profile answers cleanly back to defaults when the relevant apps are deselected.
 */
export function sanitizeProfileForSelection(
  profile: ProfileSettings,
  selectedIds: string[]
): ProfileSettings {
  const hasClassroomOrMeet =
    selectedIds.includes('google_classroom') || selectedIds.includes('google_meet');
  const hasWhatsApp = selectedIds.includes('whatsapp');

  return {
    schoolGoogleMode: hasClassroomOrMeet ? profile.schoolGoogleMode : 'personal_gmail',
    schoolRecovery: hasClassroomOrMeet ? profile.schoolRecovery : 'admin_only',
    whatsappRecovery: hasWhatsApp ? profile.whatsappRecovery : 'other_or_none',
  };
}

/**
 * Builds the in-memory graph reflecting optional user profile settings.
 * When profile uses defaults ('personal_gmail' + 'other_or_none'), returns the
 * original graph unchanged so every existing locked number stays identical.
 */
export function applyProfileToGraph(
  graph: ServiceGraphData,
  selectedIds: string[],
  profile: ProfileSettings = DEFAULT_PROFILE_SETTINGS
): ServiceGraphData {
  const cleanProfile = sanitizeProfileForSelection(profile, selectedIds);
  const needsSchoolNode =
    cleanProfile.schoolGoogleMode === 'school_account' &&
    (selectedIds.includes('google_classroom') || selectedIds.includes('google_meet'));
  const whatsappHasMainEmailRecovery =
    selectedIds.includes('whatsapp') &&
    (cleanProfile.whatsappRecovery === 'main_email' ||
      cleanProfile.whatsappRecovery === 'not_sure');

  if (!needsSchoolNode && !whatsappHasMainEmailRecovery) {
    return graph;
  }

  const nextNodes: ServiceNode[] = graph.nodes.map((node) => {
    if (needsSchoolNode && (node.id === 'google_classroom' || node.id === 'google_meet')) {
      return {
        ...node,
        resetVia: ['other_account:school_google_account'],
      };
    }

    if (whatsappHasMainEmailRecovery && node.id === 'whatsapp') {
      const supportedProtections = node.supportedProtections.includes('separate_recovery_email')
        ? node.supportedProtections
        : [...node.supportedProtections, 'separate_recovery_email' as const];

      return {
        ...node,
        supportedProtections,
        conditionalResetVia: [
          {
            mechanism: 'phone_otp',
            activeWhenProtectionOn: 'strong_2fa:whatsapp',
            requiresAlsoFallen: 'primary_email',
            blockedByProtection: 'separate_recovery_email:whatsapp',
          },
        ],
      };
    }

    return node;
  });

  if (needsSchoolNode && !nextNodes.some((n) => n.id === 'school_google_account')) {
    let schoolResetVia: ResetMechanism[] = [];
    if (cleanProfile.schoolRecovery === 'phone') {
      schoolResetVia = ['phone_otp'];
    } else if (cleanProfile.schoolRecovery === 'email') {
      schoolResetVia = ['email_link'];
    } else if (cleanProfile.schoolRecovery === 'not_sure') {
      schoolResetVia = ['phone_otp', 'email_link'];
    }

    const schoolNode: ServiceNode = {
      id: 'school_google_account',
      name: 'School Google Account',
      category: 'identity',
      resetVia: schoolResetVia,
      supportedProtections: [],
      loggedInOnPhone: true,
      secondSecret: false,
      verified: false,
      sourceNote: '',
    };

    // Place right after primary_email
    const emailIdx = nextNodes.findIndex((n) => n.id === 'primary_email');
    if (emailIdx >= 0) {
      nextNodes.splice(emailIdx + 1, 0, schoolNode);
    } else {
      nextNodes.push(schoolNode);
    }
  }

  return { nodes: nextNodes };
}
