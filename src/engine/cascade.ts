import {
  AttackConfig,
  ProtectionMetadata,
  ResetMechanism,
  ServiceGraphData,
  ServiceNode,
} from '../types/graph';
import {
  CascadeResult,
  CascadeTraceItem,
  EmergencyAction,
  ProtectionBundle,
  RankedProtection,
  RankFixesOptions,
  RankFixesResult,
} from '../types/engine';
import {
  getAllAvailableProtections,
  getNode,
  resolveNodeId,
} from './graph';
import contactsData from '../data/contacts.json';

/**
 * Returns a node's active reset mechanisms, including any conditional paths whose
 * prerequisite protection is currently enabled.
 */
export function getActiveResetMechanisms(
  node: ServiceNode,
  protectionsSet: Set<string>
): ResetMechanism[] {
  if (!node.conditionalResetVia || node.conditionalResetVia.length === 0) {
    return node.resetVia;
  }
  const combined = [...node.resetVia];
  for (const cond of node.conditionalResetVia) {
    if (
      protectionsSet.has(cond.activeWhenProtectionOn) &&
      (!cond.blockedByProtection || !protectionsSet.has(cond.blockedByProtection)) &&
      !combined.includes(cond.mechanism)
    ) {
      combined.push(cond.mechanism);
    }
  }
  return combined;
}

/**
 * Computes the cascading account takeover (domino effect) through recovery paths.
 * Pure function: operates strictly on the graph, attack scenario, and active protections.
 *
 * State: "exposed" (internal alias: "fallen").
 * An exposed account indicates the attacker has acquired the ability to reset credentials
 * or take over sessions via compromised recovery pathways.
 */
export function computeCascade(
  graph: ServiceGraphData,
  attack: AttackConfig,
  enabledProtections: string[] | Set<string> = []
): CascadeResult {
  const protectionsSet = enabledProtections instanceof Set
    ? enabledProtections
    : new Set(enabledProtections);

  // 1. Determine Wave 0 (Initial compromised entry points) & Open Root Paths
  const wave0: string[] = [];
  const openRootPaths: string[] = [];

  switch (attack.type) {
    case 'sim_swap': {
      // Remote telecom attack: attacker obtains duplicate SIM.
      // carrier_swap_protection blocks SIM swap at telecom level.
      if (!protectionsSet.has('carrier_swap_protection')) {
        wave0.push('phone_number');
        openRootPaths.push('sim_duplicate');
      }
      break;
    }

    case 'phone_stolen': {
      // Physical theft: attacker possesses the device.
      // A) Physical SIM: if sim_pin is NOT enabled, attacker can extract SIM and receive SMS.
      if (!protectionsSet.has('sim_pin')) {
        wave0.push('phone_number');
        openRootPaths.push('sim_extraction');
      }

      // B) Logged-in on-device apps: if device_biometric_lock is NOT enabled,
      // all apps logged in on the device fall immediately in Wave 0.
      if (!protectionsSet.has('device_biometric_lock')) {
        openRootPaths.push('unlocked_device');
        for (const node of graph.nodes) {
          if (node.loggedInOnPhone && !wave0.includes(node.id)) {
            wave0.push(node.id);
          }
        }
      }
      break;
    }

    case 'email_hacked': {
      // Attacker breached primary mailbox credentials.
      wave0.push('primary_email');
      // Root has already fallen: []
      break;
    }

    case 'password_leaked': {
      // Root has already fallen: []
      // Credential leaked for a specific user-selected service.
      if (attack.targetServiceId) {
        const canonical = resolveNodeId(attack.targetServiceId);
        if (graph.nodes.some((n) => n.id === canonical)) {
          wave0.push(canonical);
        }
      }

      // Password reuse across additional accounts
      if (attack.reusedOn && attack.reusedOn.length > 0) {
        for (const rawId of attack.reusedOn) {
          const canonical = resolveNodeId(rawId);
          if (!graph.nodes.some((n) => n.id === canonical)) {
            continue;
          }
          // An account falls from credential stuffing unless protected by:
          // 1) strong_2fa (non-SMS 2FA: TOTP, app PIN, passkey)
          // 2) unique_password (user does not reuse this leaked password on this account)
          const hasStrong2FA = protectionsSet.has(`strong_2fa:${canonical}`);
          const hasUniquePassword = protectionsSet.has(`unique_password:${canonical}`);

          if (!hasStrong2FA && !hasUniquePassword) {
            if (!wave0.includes(canonical)) {
              wave0.push(canonical);
            }
          }
        }
      }
      break;
    }
  }

  // 2. Iterative BFS fixpoint loop
  const fallenSet = new Set<string>(wave0);
  const waves: string[][] = wave0.length > 0 ? [[...wave0]] : [];
  const trace: CascadeTraceItem[] = [];

  for (const id of wave0) {
    let via = 'root';
    if (attack.type === 'phone_stolen' && id !== 'phone_number') {
      via = 'unlocked_device';
    } else if (
      attack.type === 'password_leaked' &&
      attack.reusedOn?.map(resolveNodeId).includes(id)
    ) {
      via = 'password_reuse';
    }
    trace.push({ id, wave: 0, via });
  }

  let waveCounter = 1;

  while (true) {
    const currentWave: string[] = [];

    for (const node of graph.nodes) {
      if (fallenSet.has(node.id)) {
        continue;
      }

      let isCompromised = false;
      let compromiseVia = '';

      for (const mechanism of getActiveResetMechanisms(node, protectionsSet)) {
        if (mechanism === 'phone_otp') {
          const hasStrong2FA = protectionsSet.has(`strong_2fa:${node.id}`);
          const conditionalPhoneGateOpen =
            hasStrong2FA &&
            (node.conditionalResetVia ?? []).some(
              (cond) =>
                cond.mechanism === 'phone_otp' &&
                protectionsSet.has(cond.activeWhenProtectionOn) &&
                (!cond.blockedByProtection || !protectionsSet.has(cond.blockedByProtection)) &&
                (!cond.requiresAlsoFallen || fallenSet.has(cond.requiresAlsoFallen))
            );
          // phone_otp is vulnerable if phone_number is fallen and strong_2fa is not active,
          // OR if a conditional AND gate (e.g. WhatsApp 2FA + main recovery email -> needs SIM + Gmail) is satisfied
          if (fallenSet.has('phone_number') && (!hasStrong2FA || conditionalPhoneGateOpen)) {
            isCompromised = true;
            compromiseVia = 'phone_otp';
            break;
          }
        } else if (mechanism === 'email_link') {
          // email_link is vulnerable if primary_email is fallen and separate_recovery_email is not active
          if (
            fallenSet.has('primary_email') &&
            !protectionsSet.has(`separate_recovery_email:${node.id}`)
          ) {
            isCompromised = true;
            compromiseVia = 'email_link';
            break;
          }
        } else if (mechanism.startsWith('other_account:')) {
          const rawTarget = mechanism.slice('other_account:'.length);
          const targetId = resolveNodeId(rawTarget);
          if (fallenSet.has(targetId)) {
            isCompromised = true;
            compromiseVia = mechanism;
            break;
          }
        }
      }

      if (isCompromised) {
        currentWave.push(node.id);
        trace.push({ id: node.id, wave: waveCounter, via: compromiseVia });
      }
    }

    if (currentWave.length === 0) {
      break; // Fixpoint reached
    }

    for (const id of currentWave) {
      fallenSet.add(id);
    }
    waves.push(currentWave);
    waveCounter++;
  }

  const fallen = waves.flat();

  // Exposure levels:
  // partial = accounts where an OTP alone is likely insufficient (e.g. UPI PIN, MPIN, transaction password)
  // takeover = accounts where recovery/credential access allows full takeover
  const partial = fallen.filter((id) => getNode(graph, id)?.secondSecret === true);
  const takeover = fallen.filter((id) => !getNode(graph, id)?.secondSecret);

  // Accounts count (excluding phone_number, which is the telecom attack surface, not a user account)
  const accountsFallen = fallen.filter((id) => id !== 'phone_number').length;
  const accountsTotal = graph.nodes.filter((n) => n.id !== 'phone_number').length;
  const accountsTakeover = takeover.filter((id) => id !== 'phone_number').length;
  const accountsPartial = partial.filter((id) => id !== 'phone_number').length;

  // 3. Financial Exposure assessment
  const atRiskFinancialAccounts = graph.nodes
    .filter((n) => n.category === 'financial' && fallenSet.has(n.id))
    .map((n) => n.id);

  const financialExposure = {
    atRiskFinancialAccounts,
    isHighRisk: atRiskFinancialAccounts.length > 0,
    mitigatedByUpiLimit: protectionsSet.has('upi_daily_limit'),
  };

  return {
    waves,
    fallen,
    exposed: fallen,
    partial,
    openRootPaths,
    trace,
    blastRadius: {
      fallen: fallen.length,
      exposed: fallen.length,
      takeover: takeover.length,
      partial: partial.length,
      accountsFallen,
      accountsTotal,
      accountsTakeover,
      accountsPartial,
      total: graph.nodes.length,
    },
    financialExposure,
  };
}

/**
 * Calculates how many active recovery paths a given protection cuts, given the baseline cascade.
 */
function countActivePathsCut(
  graph: ServiceGraphData,
  attack: AttackConfig,
  currentProtections: Set<string>,
  protection: ProtectionMetadata
): number {
  const baseline = computeCascade(graph, attack, currentProtections);
  const fallenSet = new Set(baseline.fallen);
  let pathsCut = 0;

  if (protection.type === 'strong_2fa' && protection.targetNodeId) {
    const node = getNode(graph, protection.targetNodeId);
    if (
      node &&
      getActiveResetMechanisms(node, currentProtections).includes('phone_otp') &&
      fallenSet.has('phone_number')
    ) {
      pathsCut += 1;
    }
    // Also protects against credential reuse in password_leaked
    if (
      attack.type === 'password_leaked' &&
      attack.reusedOn &&
      attack.reusedOn.map(resolveNodeId).includes(protection.targetNodeId)
    ) {
      pathsCut += 1;
    }
  } else if (protection.type === 'unique_password' && protection.targetNodeId) {
    if (
      attack.type === 'password_leaked' &&
      attack.reusedOn &&
      attack.reusedOn.map(resolveNodeId).includes(protection.targetNodeId)
    ) {
      pathsCut += 1;
    }
  } else if (protection.type === 'separate_recovery_email' && protection.targetNodeId) {
    const node = getNode(graph, protection.targetNodeId);
    const hasActiveConditionalGate = (node?.conditionalResetVia ?? []).some(
      (cond) =>
        cond.blockedByProtection === protection.id &&
        currentProtections.has(cond.activeWhenProtectionOn) &&
        fallenSet.has('phone_number') &&
        (!cond.requiresAlsoFallen || fallenSet.has(cond.requiresAlsoFallen))
    );
    if (
      node &&
      ((getActiveResetMechanisms(node, currentProtections).includes('email_link') &&
        fallenSet.has('primary_email')) ||
        hasActiveConditionalGate)
    ) {
      pathsCut += 1;
    }
  } else if (protection.type === 'sim_pin') {
    if (attack.type === 'phone_stolen') {
      // Cuts SIM extraction
      pathsCut += 1;
    }
  } else if (protection.type === 'carrier_swap_protection') {
    if (attack.type === 'sim_swap') {
      // Cuts duplicate SIM issuance
      pathsCut += 1;
    }
  } else if (protection.type === 'device_biometric_lock') {
    if (attack.type === 'phone_stolen' && !currentProtections.has('device_biometric_lock')) {
      // Cuts on-device access to logged in apps
      pathsCut += graph.nodes.filter((n) => n.loggedInOnPhone).length;
    }
  }

  return pathsCut;
}

/**
 * Ranks candidate protections by:
 * (a) reduction in fallen accounts count (descending)
 * (b) number of active recovery paths cut (descending tie-breaker)
 *
 * Also computes a greedy sequence of protections that incrementally minimize the blast radius.
 */
export function rankFixes(
  graph: ServiceGraphData,
  attack: AttackConfig,
  enabledProtections: string[] | Set<string> = [],
  options: RankFixesOptions = {}
): RankFixesResult {
  const initialSet = enabledProtections instanceof Set
    ? new Set(enabledProtections)
    : new Set(enabledProtections);

  const baseline = computeCascade(graph, attack, initialSet);
  const baselineCount = baseline.blastRadius.fallen;

  const allProtections = getAllAvailableProtections(graph).filter(
    // upi_daily_limit mitigates money loss, not account takeover, so it is excluded from rankFixes
    (p) => p.type !== 'upi_daily_limit'
  );

  const candidatePool = allProtections.filter((p) => {
    if (initialSet.has(p.id)) return false;
    if (!options.includeUncertain && p.availability === 'uncertain') return false;
    return true;
  });

  // Evaluate single-step reduction from current baseline
  const ranked: RankedProtection[] = [];

  for (const candidate of candidatePool) {
    const simulatedProtections = new Set(initialSet);
    simulatedProtections.add(candidate.id);

    const testCascade = computeCascade(graph, attack, simulatedProtections);
    const reduction = baselineCount - testCascade.blastRadius.fallen;
    const pathsCut = countActivePathsCut(graph, attack, initialSet, candidate);

    ranked.push({
      protection: candidate.id,
      reduction,
      pathsCut,
      newFallenCount: testCascade.blastRadius.fallen,
      description: candidate.description,
      availability: candidate.availability,
    });
  }

  // Sort by (a) reduction desc, (b) pathsCut desc, (c) protection id asc
  ranked.sort((a, b) => {
    if (b.reduction !== a.reduction) {
      return b.reduction - a.reduction;
    }
    if (b.pathsCut !== a.pathsCut) {
      return b.pathsCut - a.pathsCut;
    }
    return a.protection.localeCompare(b.protection);
  });

  // Compute greedySequence:
  // Apply best candidate, recompute, repeat until no more reduction is achieved
  const greedySequence: string[] = [];
  const currentSet = new Set(initialSet);

  while (true) {
    const currentBaseline = computeCascade(graph, attack, currentSet);
    if (currentBaseline.blastRadius.fallen === 0) {
      break;
    }

    const availableCandidates = candidatePool.filter((p) => !currentSet.has(p.id));
    if (availableCandidates.length === 0) {
      break;
    }

    let bestCandidate: { id: string; reduction: number; pathsCut: number } | null = null;

    for (const candidate of availableCandidates) {
      const nextSet = new Set(currentSet);
      nextSet.add(candidate.id);

      const nextCascade = computeCascade(graph, attack, nextSet);
      const reduction = currentBaseline.blastRadius.fallen - nextCascade.blastRadius.fallen;
      const pathsCut = countActivePathsCut(graph, attack, currentSet, candidate);

      if (reduction > 0) {
        if (
          !bestCandidate ||
          reduction > bestCandidate.reduction ||
          (reduction === bestCandidate.reduction && pathsCut > bestCandidate.pathsCut)
        ) {
          bestCandidate = { id: candidate.id, reduction, pathsCut };
        }
      }
    }

    if (bestCandidate && bestCandidate.reduction > 0) {
      currentSet.add(bestCandidate.id);
      greedySequence.push(bestCandidate.id);
    } else {
      // Lookahead: check if a candidate with pathsCut > 0 unlocks a reduction in the subsequent step
      // (e.g. device_biometric_lock cutting 20+ app paths, allowing sim_pin to reduce fallen to 0)
      const pathCutCandidates = availableCandidates
        .map((c) => ({
          candidate: c,
          pathsCut: countActivePathsCut(graph, attack, currentSet, c),
        }))
        .filter((c) => c.pathsCut > 0)
        .sort((a, b) => b.pathsCut - a.pathsCut);

      let unlocked = false;
      for (const { candidate } of pathCutCandidates) {
        const trialSet = new Set(currentSet);
        trialSet.add(candidate.id);

        const nextCandidates = availableCandidates.filter((p) => p.id !== candidate.id);
        let nextBest: { id: string; reduction: number } | null = null;

        for (const nextC of nextCandidates) {
          const secondSet = new Set(trialSet);
          secondSet.add(nextC.id);
          const secondCascade = computeCascade(graph, attack, secondSet);
          const red = currentBaseline.blastRadius.fallen - secondCascade.blastRadius.fallen;
          if (red > 0 && (!nextBest || red > nextBest.reduction)) {
            nextBest = { id: nextC.id, reduction: red };
          }
        }

        if (nextBest && nextBest.reduction > 0) {
          currentSet.add(candidate.id);
          greedySequence.push(candidate.id);
          unlocked = true;
          break;
        }
      }

      if (!unlocked) {
        break;
      }
    }
  }

  return {
    ranked,
    greedySequence,
  };
}

/**
 * Evaluates holistic protection bundles sorted descending by reduction in fallen accounts.
 * Bundles:
 * - separate_email_everywhere (every applicable separate_recovery_email:<id>)
 * - strong_2fa_everywhere (every verified-available strong_2fa:<id>)
 * - unique_passwords_everywhere (every id in attack.reusedOn)
 * - phone_theft_basics (device_biometric_lock + sim_pin)
 */
export function rankBundles(
  graph: ServiceGraphData,
  attack: AttackConfig,
  enabledProtections: string[] | Set<string> = []
): ProtectionBundle[] {
  const initialSet = enabledProtections instanceof Set
    ? new Set(enabledProtections)
    : new Set(enabledProtections);

  const baseline = computeCascade(graph, attack, initialSet);
  const baselineCount = baseline.blastRadius.fallen;

  // 1. separate_email_everywhere
  const separateEmailProtections = graph.nodes
    .filter((n) => n.supportedProtections.includes('separate_recovery_email'))
    .map((n) => `separate_recovery_email:${n.id}`);

  // 2. strong_2fa_everywhere (every verified-available strong_2fa)
  const verifiedStrong2FAProtections = getAllAvailableProtections(graph)
    .filter((p) => p.type === 'strong_2fa' && p.availability === 'verified-available')
    .map((p) => p.id);

  // 3. unique_passwords_everywhere (every id in reusedOn that exists in the graph)
  const uniquePasswordsProtections = (attack.reusedOn || [])
    .map(resolveNodeId)
    .filter((id) => graph.nodes.some((n) => n.id === id))
    .map((id) => `unique_password:${id}`);

  // 4. phone_theft_basics
  const phoneTheftBasics = ['device_biometric_lock', 'sim_pin'];

  const rawBundles: Array<{ id: string; label: string; protections: string[] }> = [
    {
      id: 'separate_email_everywhere',
      label: 'Separate Recovery Email Everywhere',
      protections: separateEmailProtections,
    },
    {
      id: 'strong_2fa_everywhere',
      label: 'Strong 2FA Everywhere',
      protections: verifiedStrong2FAProtections,
    },
    {
      id: 'unique_passwords_everywhere',
      label: 'Unique Passwords Everywhere',
      protections: uniquePasswordsProtections,
    },
    {
      id: 'phone_theft_basics',
      label: 'Phone Theft Basics',
      protections: phoneTheftBasics,
    },
  ];

  const bundles: ProtectionBundle[] = rawBundles.map((b) => {
    const combinedSet = new Set(initialSet);
    for (const p of b.protections) {
      combinedSet.add(p);
    }
    const testCascade = computeCascade(graph, attack, combinedSet);
    const reduction = baselineCount - testCascade.blastRadius.fallen;

    return {
      id: b.id,
      label: b.label,
      protections: b.protections,
      reduction,
      newFallenCount: testCascade.blastRadius.fallen,
    };
  });

  bundles.sort((a, b) => {
    if (b.reduction !== a.reduction) {
      return b.reduction - a.reduction;
    }
    return a.id.localeCompare(b.id);
  });

  return bundles;
}

/**
 * Returns concrete, non-generic emergency containment instructions per service.
 * Avoids synthetic phone numbers and adheres to official support workflows.
 */
function getConcreteInstruction(node: ServiceNode, fallenSet?: Set<string>): string {
  switch (node.id) {
    case 'phone_number':
      return 'Call your telecom operator immediately from an alternate phone or visit a store to block and suspend the SIM card.';
    case 'primary_email':
      return 'Log in from a secure device, reset your password, and choose "Sign out of all other sessions"; then check forwarding rules and the recovery phone/email, and remove any you don\'t recognize.';
    case 'phonepe':
      return 'Contact PhonePe support or your bank to temporarily block your PhonePe UPI profile and de-link bank accounts.';
    case 'google_pay':
      return 'Call your bank to disable UPI on your mobile number, and remove your Google Pay payment methods via your Google Account.';
    case 'paytm':
      return 'Log into Paytm on a secure device, choose "Log out from all devices", and notify Paytm Helpdesk to suspend your wallet/UPI.';
    case 'bank_mobile_app':
      return 'Call your bank’s 24x7 emergency helpline immediately to block mobile banking access and freeze linked debit/credit cards.';
    case 'net_banking':
      return 'Access your bank’s portal from a secure computer, change your login and transaction passwords, and disable net banking if compromised.';
    case 'whatsapp':
      return "Register WhatsApp again on your own phone with your number; this signs out whoever else is using it. Check the app's linked devices for any you do not recognise. Turn on two-step verification and, if you add a recovery email, use one that is not your main email. If WhatsApp asks for a PIN you did not set, someone else may have turned on two-step verification; follow the help shown in the app.";
    case 'telegram':
      return 'Log in to Telegram from a secure desktop app, terminate all active web/mobile sessions, and enable a Two-Step Verification cloud password.';
    case 'facebook':
      return 'Go to Facebook Security and Login settings, select "Log out of all sessions", and update your password.';
    case 'instagram':
      return 'Open Instagram Accounts Center, log out of all unrecognized devices, and change your password.';
    case 'amazon':
      return 'Sign in to Amazon on a trusted computer, navigate to "Login & Security", change your password, and choose "Sign-out of everything".';
    case 'flipkart':
      return 'Log in to Flipkart, update your account password, and remove any saved payment cards.';
    case 'swiggy':
      return 'Open Swiggy on a secure device, log out of all active sessions, and remove linked digital wallets and cards.';
    case 'zomato':
      return 'Log in to Zomato, revoke active mobile sessions, and review recent order history and linked UPI handles.';
    case 'ola_uber':
      return 'Sign in to your account, sign out of all active devices, and de-link saved payment cards/wallets.';
    case 'linkedin':
      return 'Go to LinkedIn Settings & Privacy > Where you are signed in, end all active sessions, and change your password.';
    case 'x':
      return 'Navigate to X Settings > Security and account access > Sessions, log out of all other sessions, and update your password.';
    case 'apple_id':
      return 'Sign in to appleid.apple.com from a trusted Apple device, review the device list to remove unknown devices, and change your Apple ID password.';
    case 'microsoft_account':
      return 'Visit account.microsoft.com/security, select "Sign out everywhere", and update your password.';
    case 'google_drive':
      return 'Visit your Google Account Security tab, revoke access for unfamiliar devices, and audit third-party apps connected to Google Drive.';
    case 'digilocker':
      return 'Log into DigiLocker, update your 6-digit security PIN, and verify your linked mobile number and Aadhaar details.';
    case 'maadhaar':
      return 'Access the UIDAI official portal to lock your Aadhaar biometrics and prevent unauthorized authentication.';
    case 'irctc':
      return 'Log in to the IRCTC portal, change your password, and verify that your profile mobile number and email address remain unaltered.';
    case 'epfo':
      return 'Log in to the EPFO Member e-Sewa portal, change your UAN member password, and verify linked bank account / KYC details.';
    case 'netflix':
      return 'Go to Netflix Account > Security > Manage access and devices, click "Sign Out of All Devices", and change your password.';
    case 'google_classroom':
    case 'google_meet':
      if (node.resetVia.includes('other_account:school_google_account')) {
        return fallenSet?.has('school_google_account')
          ? "This app uses your school Google account, so the school IT step covers it. Afterwards, check your classes and recent meetings for anything you don't recognise."
          : "Change the password and sign out other devices if the app offers it. If this is a school account, ask your school's IT admin to do it.";
      }
      return fallenSet && !fallenSet.has('primary_email')
        ? 'Change the password and sign out other devices if the app offers it.'
        : "This app uses your Google account, so the Gmail step covers it. Afterwards, check your classes and recent meetings for anything you don't recognise.";
    case 'school_google_account':
      return "Tell your school's IT admin straight away and ask them to reset your password and sign out your sessions.";
    default:
      return 'Change the password and sign out other devices if the app offers it.';
  }
}

/**
 * Returns a varied, one-sentence plain-language reason per step written for a non-technical user.
 */
function getActionRationale(
  node: ServiceNode,
  tier: 'critical_financial' | 'root_containment' | 'wave_dependent',
  _waveIndex: number,
  _attack: AttackConfig
): string {
  if (tier === 'critical_financial') {
    switch (node.id) {
      case 'phonepe':
        return 'Helps stop unauthorized payment requests on your linked bank account.';
      case 'google_pay':
        return 'Helps prevent immediate payment fraud and disconnects your Google wallet.';
      case 'paytm':
        return 'Freezes your wallet funds and helps stop anyone from sending money from your account.';
      case 'bank_mobile_app':
        return 'Blocks direct bank transfers through mobile banking.';
      case 'net_banking':
        return 'Helps prevent attackers from logging into your bank portal and wiring money.';
      default:
        return 'Freezing financial accounts immediately helps stop money from being stolen while you recover other services.';
    }
  }

  if (tier === 'root_containment') {
    if (node.id === 'phone_number') {
      return 'This is your master recovery key — freezing your SIM helps stop the attacker from receiving SMS security codes to reset your other accounts.';
    }
    if (node.id === 'primary_email') {
      return 'Your email inbox holds the keys to your digital identity; changing your password cuts off password-reset emails to secondary accounts.';
    }
    if (node.id === 'school_google_account') {
      return 'Your school Google account opens Classroom and Meet if left exposed.';
    }
    return 'This is where the leak originated; changing your password cuts off the attacker at the source.';
  }

  // Wave dependent reasons: varied and plain language for everyday citizens
  switch (node.id) {
    case 'whatsapp':
      return 'Reclaiming WhatsApp helps stop the attacker from messaging your family and friends to ask for emergency money in your name.';
    case 'telegram':
      return 'Disconnects unauthorized devices so your private chats and contact lists cannot be monitored.';
    case 'facebook':
      return 'Helps prevent the attacker from posting fake messages, impersonating you, or accessing services you log into with Facebook.';
    case 'instagram':
      return 'Helps keep your private photos and direct messages away from an attacker.';
    case 'amazon':
      return 'Helps stop fraudulent shopping orders, delivery address tampering, and unauthorized charges to saved cards.';
    case 'flipkart':
      return 'Helps prevent unauthorized purchases and removes access to saved credit or debit cards.';
    case 'netflix':
      return 'Signs out other viewers and helps prevent unexpected plan upgrades or account lockouts.';
    case 'linkedin':
      return 'Helps stop tampering with your LinkedIn profile, job search history, and workplace messages.';
    case 'x':
      return 'Helps stop the attacker from posting scam links or abusing your profile to deceive followers.';
    case 'google_drive':
      return 'Shields your private documents, tax records, and personal photos stored in cloud storage.';
    case 'google_pay':
      return 'Disconnecting linked payment methods removes them from your Google account.';
    case 'apple_id':
      return 'Helps stop unauthorized access or remote locking of your iCloud backups, photos, and linked Apple devices.';
    case 'microsoft_account':
      return 'Signs out other devices from your Microsoft account (Windows, Outlook, OneDrive).';
    case 'digilocker':
      return 'Helps stop unauthorized access to your government-issued identity documents, driving license, and Aadhaar.';
    case 'maadhaar':
      return 'Locking your Aadhaar biometrics helps prevent identity theft and unauthorized authentication attempts.';
    case 'swiggy':
      return 'Helps prevent fraudulent food orders and removes unauthorized access to saved wallets.';
    case 'zomato':
      return 'Helps stop unauthorized dining and grocery orders placed with your saved cards.';
    case 'ola_uber':
      return 'Helps prevent unauthorized rides and signs out other devices from your linked payment methods.';
    case 'irctc':
      return 'Helps prevent tickets from being booked or cancelled and helps stop tampering with your train travel history.';
    case 'epfo':
      return 'Helps stop fraudulent transfer requests on your provident fund balance and retirement savings.';
    default:
      return `Updating ${node.name} helps stop the attacker from accessing your personal data or misusing your profile.`;
  }
}

/**
 * Architectural Rationale:
 * Financial freeze goes first only when the attacker holds the phone or SIM (phone_stolen, sim_swap)
 * or the financial account is a full takeover. In email_hacked and password_leaked, secure the root
 * first and treat partial financial nodes as normal wave dependents.
 */
export function makeEmergencyOrder(
  graph: ServiceGraphData,
  attack: AttackConfig
): EmergencyAction[] {
  // Baseline unprotected cascade for this attack
  const cascade = computeCascade(graph, attack, []);
  const fallenSet = new Set(cascade.fallen);

  const actions: EmergencyAction[] = [];
  const handledNodes = new Set<string>();

  const attackerHoldsPhoneOrSim =
    attack.type === 'phone_stolen' || attack.type === 'sim_swap';

  const FINANCIAL_FREEZE_IDS = new Set([
    'phonepe',
    'google_pay',
    'paytm',
    'bank_mobile_app',
    'net_banking',
  ]);

  const appendReportStepIfFinancialExposed = () => {
    const hasExposedFinancial = Array.from(FINANCIAL_FREEZE_IDS).some((id) =>
      fallenSet.has(id)
    );
    if (!hasExposedFinancial) return;
    const helpline = contactsData.national_cybercrime_helpline.value || '1930';
    actions.push({
      step: 0,
      targetId: 'report_fraud',
      name: 'Report unauthorized transfer',
      category: 'financial',
      tier: 'critical_financial',
      kind: 'REPORT',
      instruction: `If money has left any account, call ${helpline} and your bank straight away. A fast report gives the best chance to freeze the transfer.`,
      rationale:
        'Immediate reporting to your bank and the national cybercrime helpline gives the best chance to freeze fraudulent transfers before funds leave the system.',
      stepsVerified: false,
      note: "Steps change often; check each app's help page.",
    });
  };

  if (attackerHoldsPhoneOrSim) {
    // 1. SIM / operator containment step first
    if (fallenSet.has('phone_number') && !handledNodes.has('phone_number')) {
      const phoneNode = getNode(graph, 'phone_number');
      handledNodes.add('phone_number');
      actions.push({
        step: 0,
        targetId: 'phone_number',
        name: phoneNode ? phoneNode.name : 'Mobile SIM Card',
        category: 'core',
        tier: 'root_containment',
        kind: 'ACCOUNT',
        instruction: phoneNode
          ? getConcreteInstruction(phoneNode, fallenSet)
          : 'Call your telecom operator immediately from an alternate phone or visit a store to block and suspend the SIM card.',
        rationale: phoneNode
          ? getActionRationale(phoneNode, 'root_containment', 0, attack)
          : 'Freezing your SIM helps stop the attacker from receiving SMS security codes to reset your other accounts.',
        stepsVerified: false,
        note: "Steps change often; check each app's help page.",
      });
    }

    // 2. REPORT step right after first containment step when a financial app is exposed
    appendReportStepIfFinancialExposed();

    // 3. Financial freeze steps
    const financialNodes = graph.nodes.filter(
      (n) => n.category === 'financial' && fallenSet.has(n.id)
    );

    for (const node of financialNodes) {
      handledNodes.add(node.id);
      actions.push({
        step: 0,
        targetId: node.id,
        name: node.name,
        category: node.category,
        tier: 'critical_financial',
        kind: 'ACCOUNT',
        instruction: getConcreteInstruction(node, fallenSet),
        rationale: getActionRationale(node, 'critical_financial', 0, attack),
        stepsVerified: false,
        note: "Steps change often; check each app's help page.",
      });
    }

    // 4. DEVICE step for physical handset (phone_stolen)
    if (attack.type === 'phone_stolen') {
      actions.push({
        step: 0,
        targetId: 'device',
        name: 'Stolen Smartphone (Hardware)',
        category: 'core',
        tier: 'root_containment',
        kind: 'DEVICE',
        instruction:
          'Use Find My Device (Android) or Find My (iPhone) from another device to lock or erase the phone; file a police complaint first, then block the handset by IMEI on Sanchar Saathi (sancharsaathi.gov.in, "Block your lost/stolen mobile"). Tip: Note your IMEI now (dial *#06# or check the box or invoice).',
        rationale:
          'Locking or erasing your phone remotely limits access to on-device data and allows telecom operators and police to block the physical handset.',
        stepsVerified: false,
        note: "Steps change often; check each app's help page.",
      });
    }

    // 5. Primary email if exposed before downstream waves
    if (fallenSet.has('primary_email') && !handledNodes.has('primary_email')) {
      const emailNode = getNode(graph, 'primary_email');
      handledNodes.add('primary_email');
      actions.push({
        step: 0,
        targetId: 'primary_email',
        name: emailNode ? emailNode.name : 'Primary Email (Gmail)',
        category: 'identity',
        tier: 'root_containment',
        kind: 'ACCOUNT',
        instruction: emailNode
          ? getConcreteInstruction(emailNode, fallenSet)
          : 'Log in from a secure device, reset your password, and choose "Sign out of all other sessions"; then check forwarding rules and the recovery phone/email, and remove any you don\'t recognize.',
        rationale: emailNode
          ? getActionRationale(emailNode, 'root_containment', 0, attack)
          : 'Your email inbox holds the keys to your digital identity; changing your password cuts off password-reset emails to secondary accounts.',
        stepsVerified: false,
        note: "Steps change often; check each app's help page.",
      });
    }
  } else {
    // email_hacked or password_leaked: first root containment step, then REPORT, then full-takeover financial
    if (attack.type === 'email_hacked' && fallenSet.has('primary_email') && !handledNodes.has('primary_email')) {
      const emailNode = getNode(graph, 'primary_email');
      handledNodes.add('primary_email');
      actions.push({
        step: 0,
        targetId: 'primary_email',
        name: emailNode ? emailNode.name : 'Primary Email (Gmail)',
        category: 'identity',
        tier: 'root_containment',
        kind: 'ACCOUNT',
        instruction: emailNode
          ? getConcreteInstruction(emailNode, fallenSet)
          : 'Log in from a secure device, reset your password, and choose "Sign out of all other sessions"; then check forwarding rules and the recovery phone/email, and remove any you don\'t recognize.',
        rationale: emailNode
          ? getActionRationale(emailNode, 'root_containment', 0, attack)
          : 'Your email inbox holds the keys to your digital identity; changing your password cuts off password-reset emails to secondary accounts.',
        stepsVerified: false,
        note: "Steps change often; check each app's help page.",
      });
    }

    if (attack.type === 'password_leaked' && attack.targetServiceId) {
      const canonicalTarget = resolveNodeId(attack.targetServiceId);
      if (fallenSet.has(canonicalTarget) && !handledNodes.has(canonicalTarget)) {
        handledNodes.add(canonicalTarget);
        const targetNode = getNode(graph, canonicalTarget);
        actions.push({
          step: 0,
          targetId: canonicalTarget,
          name: targetNode ? targetNode.name : canonicalTarget,
          category: targetNode ? targetNode.category : 'identity',
          tier: 'root_containment',
          kind: 'ACCOUNT',
          instruction: targetNode
            ? getConcreteInstruction(targetNode, fallenSet)
            : `Log in to ${canonicalTarget} immediately, update your password, and log out of all other sessions.`,
          rationale: targetNode
            ? getActionRationale(targetNode, 'root_containment', 0, attack)
            : 'This is where the leak originated; changing your password cuts off the attacker at the source.',
          stepsVerified: false,
          note: "Steps change often; check each app's help page.",
        });
      }
    }

    // REPORT step right after first containment step when a financial app is exposed
    appendReportStepIfFinancialExposed();

    // Full-takeover financial nodes (with !secondSecret), if any not yet handled
    const fullTakeoverFinancialNodes = graph.nodes.filter(
      (n) =>
        n.category === 'financial' &&
        fallenSet.has(n.id) &&
        !n.secondSecret &&
        !handledNodes.has(n.id)
    );

    for (const node of fullTakeoverFinancialNodes) {
      handledNodes.add(node.id);
      actions.push({
        step: 0,
        targetId: node.id,
        name: node.name,
        category: node.category,
        tier: 'critical_financial',
        kind: 'ACCOUNT',
        instruction: getConcreteInstruction(node, fallenSet),
        rationale: getActionRationale(node, 'critical_financial', 0, attack),
        stepsVerified: false,
        note: "Steps change often; check each app's help page.",
      });
    }
  }

  // 3. Downstream wave dependents
  // Category weight tie-breaker within waves:
  const categoryWeight: Record<string, number> = {
    identity: 6,
    communication: 5,
    work: 4,
    commerce: 3,
    social: 2,
    entertainment: 1,
    core: 0,
    financial: 7,
  };

  const remainingFallen: { id: string; waveIndex: number; node: ServiceNode }[] = [];

  cascade.waves.forEach((wave, waveIdx) => {
    for (const nodeId of wave) {
      if (!handledNodes.has(nodeId)) {
        const node = getNode(graph, nodeId);
        if (node) {
          remainingFallen.push({ id: nodeId, waveIndex: waveIdx, node });
          handledNodes.add(nodeId);
        }
      }
    }
  });

  remainingFallen.sort((a, b) => {
    if (a.waveIndex !== b.waveIndex) {
      return a.waveIndex - waveIndexSortHelper(a.waveIndex, b.waveIndex);
    }
    const weightA = categoryWeight[a.node.category] ?? 0;
    const weightB = categoryWeight[b.node.category] ?? 0;
    return weightB - weightA;
  });

  for (const item of remainingFallen) {
    let instruction = getConcreteInstruction(item.node, fallenSet);
    if (
      item.node.category === 'financial' &&
      item.node.secondSecret &&
      !attackerHoldsPhoneOrSim
    ) {
      instruction =
        'Check for unknown devices or payment methods; change your UPI PIN if anything looks wrong.';
    }

    actions.push({
      step: 0,
      targetId: item.node.id,
      name: item.node.name,
      category: item.node.category,
      tier: 'wave_dependent',
      kind: 'ACCOUNT',
      instruction,
      rationale: getActionRationale(item.node, 'wave_dependent', item.waveIndex, attack),
      stepsVerified: false,
      note: "Steps change often; check each app's help page.",
    });
  }

  // Assign sequential step numbers 1..N
  actions.forEach((act, idx) => {
    act.step = idx + 1;
  });

  return actions;
}

function waveIndexSortHelper(a: number, b: number): number {
  return a - b;
}
