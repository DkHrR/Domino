import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { loadEnvConfig, scrubApiKey, getAiDiagnosisLine, sliceExistingNodeIdsForServer } from './env.js';
import { validateAppDraft } from '../src/engine/appValidator.ts';
import {
  generateAttackSpecificExplanation,
} from '../src/engine/explainerTemplates.ts';
import { validateExplainerOutput } from '../src/engine/explainerValidator.ts';
import {
  sanitizeDraftAppInput,
  sanitizeExplainInput,
} from '../src/engine/inputSanitizer.ts';

const envConfig = loadEnvConfig();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.resolve(__dirname, '../dist');

const isOffline =
  process.argv.includes('--offline') || process.env.DOMINO_OFFLINE === 'true';

const app = express();
app.set('trust proxy', 1);
const PORT = envConfig.port || 3001;
const GEMINI_API_KEY = isOffline ? null : envConfig.apiKey || null;
const GEMINI_MODEL = envConfig.model || 'gemini-2.5-flash';
const XPOSEDORNOT_API_BASE_URL = envConfig.xposedOrNotApiBaseUrl || 'https://api.xposedornot.com';

// 1. Request body limit: max 10 KB
app.use(express.json({ limit: '10kb' }));

// 2. CORS for Vite dev origin, local loopback, and same-origin hosted requests
const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
];

app.use((req, res, next) => {
  const reqHost = (req.get('x-forwarded-host') || req.get('host') || '')
    .split(',')[0]
    .trim();
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin, local dev/loopback origins, or same-origin hosted requests
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        (reqHost && (origin === `https://${reqHost}` || origin === `http://${reqHost}`))
      ) {
        callback(null, true);
      } else {
        callback(new Error('Blocked by CORS'));
      }
    },
  })(req, res, next);
});

// 3. POST-only guard & In-memory Rate Limiting on /api/draft-app and /api/explain:
//    20 requests per 10 minutes per IP (trust proxy is enabled above)
const rateLimitMap = new Map();
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 20;

app.use(['/api/draft-app', '/api/explain'], (req, res, next) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed: use POST' });
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const clientData = rateLimitMap.get(ip) || { timestamps: [] };

  // Filter timestamps within the sliding 10-minute window
  clientData.timestamps = clientData.timestamps.filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS
  );

  if (clientData.timestamps.length >= RATE_LIMIT_MAX) {
    return res.status(429).json({
      error: 'Rate limit exceeded: maximum 20 requests per 10 minutes allowed',
    });
  }

  clientData.timestamps.push(now);
  rateLimitMap.set(ip, clientData);
  next();
});

// Helper: Safely redacts API keys from text or URL for logging
function redactKey(str) {
  return scrubApiKey(str, GEMINI_API_KEY || '');
}

// ----------------------------------------------------
// GET /api/health
// ----------------------------------------------------
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    aiConfigured: Boolean(GEMINI_API_KEY && GEMINI_MODEL),
    breachConfigured: !isOffline,
    model: GEMINI_MODEL,
    offline: isOffline,
  });
});

// ----------------------------------------------------
// POST /api/breach-check
// Separate rate limits: 5 per 10 minutes per IP, 20 per hour and 80 per day overall.
// Never logs request body, address, or raw XposedOrNot response.
// ----------------------------------------------------
const BREACH_IP_WINDOW_MS = 10 * 60 * 1000;
const BREACH_IP_MAX = 5;
const BREACH_GLOBAL_HOUR_WINDOW_MS = 60 * 60 * 1000;
const BREACH_GLOBAL_HOUR_MAX = 20;
const BREACH_GLOBAL_DAY_WINDOW_MS = 24 * 60 * 60 * 1000;
const BREACH_GLOBAL_DAY_MAX = 80;
const EMAIL_ADDRESS_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

export function createBreachRouter({
  offline = false,
  xposedOrNotBaseUrl = 'https://api.xposedornot.com',
  now: getNow = () => Date.now(),
} = {}) {
  const router = express.Router();
  const breachIpRateMap = new Map();
  const breachGlobalHourTimestamps = [];
  const breachGlobalDayTimestamps = [];

  router.use((req, res, next) => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed: use POST' });
    }

    const now = getNow();
    while (
      breachGlobalHourTimestamps.length > 0 &&
      now - breachGlobalHourTimestamps[0] >= BREACH_GLOBAL_HOUR_WINDOW_MS
    ) {
      breachGlobalHourTimestamps.shift();
    }
    while (
      breachGlobalDayTimestamps.length > 0 &&
      now - breachGlobalDayTimestamps[0] >= BREACH_GLOBAL_DAY_WINDOW_MS
    ) {
      breachGlobalDayTimestamps.shift();
    }

    if (
      breachGlobalHourTimestamps.length >= BREACH_GLOBAL_HOUR_MAX ||
      breachGlobalDayTimestamps.length >= BREACH_GLOBAL_DAY_MAX
    ) {
      return res.status(429).json({
        error: 'Too many checks right now. Please try again later.',
      });
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const ipEntry = breachIpRateMap.get(ip) || { timestamps: [] };
    ipEntry.timestamps = ipEntry.timestamps.filter((t) => now - t < BREACH_IP_WINDOW_MS);
    if (ipEntry.timestamps.length >= BREACH_IP_MAX) {
      return res.status(429).json({
        error: 'Too many checks right now. Please try again later.',
      });
    }

    ipEntry.timestamps.push(now);
    breachIpRateMap.set(ip, ipEntry);
    breachGlobalHourTimestamps.push(now);
    breachGlobalDayTimestamps.push(now);
    next();
  });

  router.post('/', async (req, res) => {
    if (offline) {
      return res.status(503).json({
        error: 'Breach check is not available in offline mode.',
      });
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || body.confirmOwn !== true) {
      return res.status(400).json({
        error: 'Please confirm that this is your own address.',
      });
    }

    const candidate = typeof body.email === 'string' ? body.email.trim() : '';
    if (!candidate || candidate.length > 254 || !EMAIL_ADDRESS_RE.test(candidate)) {
      return res.status(400).json({
        error: 'Please enter a valid address (254 characters or fewer).',
      });
    }

    const endpoint = `${xposedOrNotBaseUrl}/v1/breach-analytics?email=${encodeURIComponent(candidate)}`;
    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Domino-teaching-tool',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (response.status === 404) {
        return res.json({
          found: false,
          breachCount: 0,
          breaches: [],
          pasteCount: 0,
          riskScore: null,
          riskLabel: null,
        });
      }
      if (response.status === 429) {
        return res.status(429).json({
          error: 'Too many checks right now. Please try again later.',
        });
      }
      if (response.status === 400) {
        return res.status(400).json({
          error: 'Please enter a valid address.',
        });
      }
      if (!response.ok) {
        console.warn(`[XPOSEDORNOT NON-200 ${response.status}]`);
        return res.status(502).json({
          error: 'Breach check service is temporarily unavailable.',
        });
      }

      const rawData = await response.json();
      const rawBreaches = Array.isArray(rawData?.ExposedBreaches?.breaches_details)
        ? rawData.ExposedBreaches.breaches_details
        : [];
      const sorted = [...rawBreaches].sort((a, b) =>
        String(b?.xposed_date || '').localeCompare(String(a?.xposed_date || ''))
      );
      const breaches = sorted.map((b) => ({
        company: String(b?.breach || b?.domain || 'Unknown service'),
        date: String(b?.xposed_date || 'Unknown'),
        dataExposed:
          typeof b?.xposed_data === 'string'
            ? b.xposed_data
                .split(';')
                .map((item) => item.trim())
                .filter(Boolean)
            : [],
      }));

      const pasteRaw = Number(rawData?.PastesSummary?.cnt ?? 0);
      const pasteCount = Number.isFinite(pasteRaw) && pasteRaw >= 0 ? pasteRaw : 0;

      const riskEntry = Array.isArray(rawData?.BreachMetrics?.risk)
        ? rawData.BreachMetrics.risk[0]
        : null;
      const riskScore =
        riskEntry && typeof riskEntry.risk_score === 'number' && Number.isFinite(riskEntry.risk_score)
          ? riskEntry.risk_score
          : null;
      const riskLabel =
        riskEntry && typeof riskEntry.risk_label === 'string' && riskEntry.risk_label.trim()
          ? riskEntry.risk_label.trim()
          : null;

      return res.json({
        found: rawBreaches.length > 0 || pasteCount > 0,
        breachCount: rawBreaches.length,
        breaches,
        pasteCount,
        riskScore,
        riskLabel,
      });
    } catch {
      console.warn('[XPOSEDORNOT BREACH-CHECK ERROR]');
      return res.status(502).json({
        error: 'Breach check service is temporarily unavailable.',
      });
    }
  });

  return router;
}

app.use(
  '/api/breach-check',
  createBreachRouter({
    offline: isOffline,
    xposedOrNotBaseUrl: XPOSEDORNOT_API_BASE_URL,
  })
);

// ----------------------------------------------------
// GET /api/selftest
// Makes one tiny live Gemini call and returns { ok, httpStatus, model, errorMessage? }
// Never includes the key anywhere. Logs non-200 responses to console.
// ----------------------------------------------------
app.get('/api/selftest', async (req, res) => {
  if (!GEMINI_API_KEY) {
    return res.json({
      ok: false,
      httpStatus: 0,
      model: GEMINI_MODEL,
      errorMessage: 'No key configured',
      diagnosis: getAiDiagnosisLine({ ok: false, httpStatus: 0, errorMessage: 'No key configured' }),
    });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'ping' }] }],
        generationConfig: { maxOutputTokens: 1 },
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (response.ok) {
      return res.json({
        ok: true,
        httpStatus: response.status,
        model: GEMINI_MODEL,
        diagnosis: 'OK.',
      });
    }

    const rawError = await response.text();
    const redacted = redactKey(rawError);
    console.warn(`[GEMINI SELFTEST NON-200 ${response.status}]`, redacted.slice(0, 200));

    let shortReason = `HTTP ${response.status}`;
    let errorStatus;
    let errorReason;
    try {
      const parsed = JSON.parse(redacted);
      if (parsed.error?.message) {
        shortReason = parsed.error.message.slice(0, 100);
      }
      if (typeof parsed.error?.status === 'string') {
        errorStatus = parsed.error.status;
      }
      if (Array.isArray(parsed.error?.details)) {
        const detailWithReason = parsed.error.details.find(
          (d) => typeof d?.reason === 'string'
        );
        if (detailWithReason) {
          errorReason = detailWithReason.reason;
        }
      }
    } catch (_) {}

    return res.json({
      ok: false,
      httpStatus: response.status,
      model: GEMINI_MODEL,
      errorMessage: shortReason,
      errorStatus,
      errorReason,
      diagnosis: getAiDiagnosisLine({
        ok: false,
        httpStatus: response.status,
        errorStatus,
        errorReason,
        errorMessage: shortReason,
      }),
    });
  } catch (err) {
    const msg = redactKey(err.message);
    console.warn('[GEMINI SELFTEST ERROR]', msg);
    return res.json({
      ok: false,
      httpStatus: 0,
      model: GEMINI_MODEL,
      errorMessage: msg,
      diagnosis: getAiDiagnosisLine({ ok: false, httpStatus: 0, errorMessage: msg }),
    });
  }
});

// ----------------------------------------------------
// POST /api/draft-app
// Input hygiene: appName max 40 chars, letters/digits/space and . - & only.
// Returns source: "ai" ONLY when Gemini really answered and passed validation.
// Otherwise returns { success: false, reason: "ai_unavailable" }.
// ----------------------------------------------------
app.post('/api/draft-app', async (req, res) => {
  const sanitizeResult = sanitizeDraftAppInput(req.body);
  if (!sanitizeResult.valid) {
    return res.status(400).json({
      success: false,
      error: sanitizeResult.error,
    });
  }

  const { appName, existingNodeIds } = sanitizeResult.data;

  if (GEMINI_API_KEY && GEMINI_MODEL) {
    const prompt = `You are an expert security auditor of mobile apps and web services in India.
Analyze the account recovery architecture of the service: "${appName}".
Return a JSON object conforming strictly to this vocabulary:
- "name": string (official clean name of the service, e.g. "Zerodha Kite")
- "category": one of exactly ["financial", "identity", "communication", "social", "commerce", "transport", "work", "entertainment", "core"]
- "resetVia": array containing ONLY items from ["phone_otp", "email_link", "other_account:<id>"] where other_account must ONLY be one of existing ids: ${JSON.stringify(sliceExistingNodeIdsForServer(existingNodeIds))}
- "supportedProtections": array containing ONLY items from ["strong_2fa", "separate_recovery_email", "upi_daily_limit"] that this app actually supports
- "secondSecret": boolean (true if high-value transactions require a secondary MPIN, UPI PIN, or transaction password)
- "loggedInOnPhone": boolean (true if commonly kept logged in on a smartphone app)

Output raw JSON ONLY. No markdown fences, no explanatory text.`;

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': GEMINI_API_KEY,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
        signal: AbortSignal.timeout(7500),
      });

      if (response.ok) {
        const data = await response.json();
        const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidateText) {
          const parsed = JSON.parse(candidateText);
          const validation = validateAppDraft(parsed, existingNodeIds);
          if (validation.success && validation.data) {
            return res.json({
              success: true,
              draft: validation.data,
              source: 'ai',
            });
          }
        }
      } else {
        const rawError = await response.text();
        console.warn(`[GEMINI DRAFT NON-200 ${response.status}]`, redactKey(rawError).slice(0, 200));
      }
    } catch (err) {
      console.warn('[GEMINI DRAFT ERROR]', redactKey(err.message));
    }
  }

  // Non-AI fallback: Return honest failure so frontend displays MANUAL entry form
  return res.json({
    success: false,
    reason: 'ai_unavailable',
    error: 'AI unavailable',
  });
});

// ----------------------------------------------------
// POST /api/explain
// Input hygiene: attackType in 4 known, arrays max 10, items max 40 chars.
// Post-check on Gemini output: discard text if banned phrases or not 4-6 sentences.
// Source: "gemini" for Gemini output; "builtin" for template output.
// ----------------------------------------------------
app.post('/api/explain', async (req, res) => {
  const sanitizeResult = sanitizeExplainInput(req.body);
  if (!sanitizeResult.valid) {
    return res.status(400).json({
      success: false,
      error: sanitizeResult.error,
    });
  }

  const {
    attackType,
    accountsFallen,
    accountsTotal,
    accountsPartial,
    exposedAppNames,
    topFixNames,
    language,
  } = sanitizeResult.data;

  // Attempt Gemini API generation first if configured
  if (GEMINI_API_KEY && GEMINI_MODEL) {
    const langNames = { en: 'English', hi: 'Hindi', mr: 'Marathi' };
    const prompt = `You are explaining digital security to an everyday smartphone user in India in simple words.
Scenario:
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
7. Plain text only. No bullets, no headings.`;

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': GEMINI_API_KEY,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 350,
          },
        }),
        signal: AbortSignal.timeout(7500),
      });

      if (response.ok) {
        const data = await response.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          // Post-check: discard text if it contains banned phrases or is not 4 to 6 sentences
          const postCheck = validateExplainerOutput(text, language);
          if (postCheck.valid) {
            return res.json({
              success: true,
              explanation: text,
              source: 'gemini',
            });
          } else {
            console.warn(`[GEMINI EXPLAIN DISCARDED] Post-check failed: ${postCheck.reason}`);
          }
        }
      } else {
        const rawError = await response.text();
        console.warn(`[GEMINI EXPLAIN NON-200 ${response.status}]`, redactKey(rawError).slice(0, 200));
      }
    } catch (err) {
      console.warn('[GEMINI EXPLAIN ERROR]', redactKey(err.message));
    }
  }

  // Attack-specific template fallback (guarantees 4-6 sentences, zero banned words)
  const templateText = generateAttackSpecificExplanation({
    attackType,
    accountsFallen,
    accountsTotal,
    accountsPartial,
    exposedAppNames,
    topFixNames,
    language,
  });

  return res.json({
    success: true,
    explanation: templateText,
    source: 'builtin',
  });
});

// ----------------------------------------------------
// Static file serving for "npm run demo" (serves built app & API from single process)
// ----------------------------------------------------
  if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      if (req.path.startsWith('/assets/')) {
        return res.status(404).type('text/plain').send('Asset not found');
      }
      return res.sendFile(path.join(distPath, 'index.html'));
    }
    next();
  });
}

// Plain JSON error handler (never leaks API key or HTML stack traces)
app.use((err, req, res, _next) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return res.status(413).json({
      error: 'Request body too large: maximum 10 kB allowed',
    });
  }
  if (err?.type === 'entity.parse.failed' || err?.status === 400) {
    return res.status(400).json({
      error: 'Invalid JSON request body',
    });
  }
  const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 500;
  return res.status(status).json({
    error: redactKey(err?.message || 'Internal server error'),
  });
});

const isMainModule =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Domino Proxy listening on http://localhost:${PORT}`);
    if (isOffline) {
      console.log('Domino running in OFFLINE mode (AI disabled)');
    } else {
      console.log(`Model configured from .env: ${GEMINI_MODEL}`);
    }

    if (process.argv.includes('--open') || process.env.DOMINO_OPEN === 'true') {
      const url = `http://localhost:${PORT}`;
      const startCmd =
        process.platform === 'win32'
          ? `start "" "${url}"`
          : process.platform === 'darwin'
          ? `open "${url}"`
          : `xdg-open "${url}"`;
      import('child_process').then(({ exec }) => {
        exec(startCmd, (err) => {
          if (err) console.warn('[DEMO BROWSER OPEN ERROR]', err.message);
        });
      });
    }
  });
}
