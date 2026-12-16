import { sliceExistingNodeIdsForServer } from './env.js';

export const DEFAULT_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
export const DEFAULT_NVIDIA_MODEL = 'meta/llama-3.3-70b-instruct';
export const DEFAULT_AI_DAILY_LIMIT = 300;
export const AI_PER_MINUTE_LIMIT = 30;
export const AI_TIMEOUT_MS = 20000;
export const AI_BUSY_MESSAGE = 'The AI is busy. Try again in a minute.';
export const AI_UNAVAILABLE_MESSAGE = 'AI is not available right now';

function parsePositiveInt(raw, fallback) {
  const num = Number.parseInt(String(raw ?? '').trim(), 10);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

export function getNvidiaConfig(env = process.env) {
  const apiKey = typeof env.NVIDIA_API_KEY === 'string' ? env.NVIDIA_API_KEY.trim() : '';
  const baseUrlRaw =
    typeof env.NVIDIA_BASE_URL === 'string' && env.NVIDIA_BASE_URL.trim()
      ? env.NVIDIA_BASE_URL.trim()
      : DEFAULT_NVIDIA_BASE_URL;
  const baseUrl = baseUrlRaw.replace(/\/+$/, '');
  const model =
    typeof env.NVIDIA_MODEL === 'string' && env.NVIDIA_MODEL.trim()
      ? env.NVIDIA_MODEL.trim()
      : DEFAULT_NVIDIA_MODEL;
  const dailyLimit = parsePositiveInt(env.AI_DAILY_LIMIT, DEFAULT_AI_DAILY_LIMIT);

  return {
    apiKey,
    baseUrl,
    model,
    dailyLimit,
  };
}

export function buildDraftAppMessages({ appName, existingNodeIds }) {
  return [
    {
      role: 'system',
      content: 'You are an expert security auditor of mobile apps and web services in India.',
    },
    {
      role: 'user',
      content: `Analyze the account recovery architecture of the service: "${appName}".
Return a JSON object conforming strictly to this vocabulary:
- "name": string (official clean name of the service, e.g. "Zerodha Kite")
- "category": one of exactly ["financial", "identity", "communication", "social", "commerce", "transport", "work", "entertainment", "core"]
- "resetVia": array containing ONLY items from ["phone_otp", "email_link", "other_account:<id>"] where other_account must ONLY be one of existing ids: ${JSON.stringify(sliceExistingNodeIdsForServer(existingNodeIds))}
- "supportedProtections": array containing ONLY items from ["strong_2fa", "separate_recovery_email", "upi_daily_limit"] that this app actually supports
- "secondSecret": boolean (true if high-value transactions require a secondary MPIN, UPI PIN, or transaction password)
- "loggedInOnPhone": boolean (true if commonly kept logged in on a smartphone app)

Output raw JSON ONLY. No markdown fences, no explanatory text.`,
    },
  ];
}

export function buildExplainMessages({
  attackType,
  accountsFallen,
  accountsTotal,
  accountsPartial,
  exposedAppNames,
  topFixNames,
  language,
}) {
  const langNames = { en: 'English', hi: 'Hindi', mr: 'Marathi' };
  return [
    {
      role: 'system',
      content:
        'You are explaining digital security to an everyday smartphone user in India in simple words.',
    },
    {
      role: 'user',
      content: `Scenario:
- Threat scenario: "${attackType}"
- Accounts compromised: ${accountsFallen} out of ${accountsTotal} total accounts
- Accounts with secondary PIN protection standing: ${accountsPartial}
- Sample affected accounts: ${exposedAppNames.slice(0, 4).join(', ')}
- Recommended primary defenses: ${topFixNames.slice(0, 2).join(', ')}

Instructions:
1. Explain in ${langNames[language]}.
2. Write between 4 and 6 short, clear, non-technical sentences.
3. Absolutely NO cybersecurity jargon (do not use "lateral movement", "threat actor", "attack vector").
4. NEVER use the words "hack", "hacked", or "hacker" in any language. Use "exposed" instead.
5. NEVER say anything is "100% safe" or "completely safe". Use "much safer" instead.
6. Mention PIN-protected financial apps only if ${accountsPartial} > 0.
7. Plain text only. No bullets, no headings.`,
    },
  ];
}

export function createAiProvider({
  fetchImpl = (...args) => globalThis.fetch(...args),
  getEnv = () => process.env,
  now = () => Date.now(),
  logger = console,
  perMinuteLimit = AI_PER_MINUTE_LIMIT,
  timeoutMs = AI_TIMEOUT_MS,
} = {}) {
  const minuteTimestamps = [];
  const dayTimestamps = [];

  const getConfig = () => getNvidiaConfig(getEnv());

  const isConfigured = (offline = false) => {
    if (offline) return false;
    const cfg = getConfig();
    return Boolean(cfg.apiKey && cfg.model);
  };

  const tryConsumeGlobalQuota = (dailyLimit) => {
    const current = now();
    while (minuteTimestamps.length > 0 && current - minuteTimestamps[0] >= 60 * 1000) {
      minuteTimestamps.shift();
    }
    while (dayTimestamps.length > 0 && current - dayTimestamps[0] >= 24 * 60 * 60 * 1000) {
      dayTimestamps.shift();
    }
    if (minuteTimestamps.length >= perMinuteLimit || dayTimestamps.length >= dailyLimit) {
      return false;
    }
    minuteTimestamps.push(current);
    dayTimestamps.push(current);
    return true;
  };

  const chatCompletion = async ({ messages, maxTokens = 1024, offline = false }) => {
    const cfg = getConfig();
    if (offline || !cfg.apiKey) {
      return {
        ok: false,
        status: 503,
        available: false,
        model: cfg.model,
        error: AI_UNAVAILABLE_MESSAGE,
      };
    }

    if (!tryConsumeGlobalQuota(cfg.dailyLimit)) {
      return {
        ok: false,
        status: 429,
        available: true,
        model: cfg.model,
        error: AI_BUSY_MESSAGE,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const url = `${cfg.baseUrl}/chat/completions`;
      const clampedMaxTokens = Math.min(Math.max(1, Number(maxTokens) || 1024), 1024);
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: cfg.model,
          messages,
          temperature: 0.3,
          max_tokens: clampedMaxTokens,
          stream: false,
        }),
        signal: controller.signal,
      });

      if (response.status === 429) {
        logger.warn('[AI ERROR] status=429');
        return {
          ok: false,
          status: 429,
          available: true,
          model: cfg.model,
          error: AI_BUSY_MESSAGE,
        };
      }

      if (!response.ok) {
        logger.warn(`[AI ERROR] status=${response.status}`);
        return {
          ok: false,
          status: 503,
          available: true,
          model: cfg.model,
          error: AI_UNAVAILABLE_MESSAGE,
        };
      }

      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        logger.warn('[AI ERROR] status=200');
        return {
          ok: false,
          status: 503,
          available: true,
          model: cfg.model,
          error: AI_UNAVAILABLE_MESSAGE,
        };
      }

      return {
        ok: true,
        status: 200,
        available: true,
        model: cfg.model,
        content: content.trim(),
      };
    } catch (err) {
      const code = err?.name === 'AbortError' ? 'timeout' : 'network';
      logger.warn(`[AI ERROR] status=${code}`);
      return {
        ok: false,
        status: 503,
        available: true,
        model: cfg.model,
        error: AI_UNAVAILABLE_MESSAGE,
      };
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    getConfig,
    isConfigured,
    chatCompletion,
  };
}
