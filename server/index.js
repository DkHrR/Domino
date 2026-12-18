import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import {
  loadDotenvIntoProcessEnv,
  loadEnvConfig,
  scrubApiKey,
} from './env.js';
import {
  AI_BUSY_MESSAGE,
  AI_UNAVAILABLE_MESSAGE,
  buildDraftAppMessages,
  buildExplainMessages,
  createAiProvider,
} from './aiProvider.js';
import { validateAppDraft } from '../src/engine/appValidator.ts';
import {
  generateAttackSpecificExplanation,
} from '../src/engine/explainerTemplates.ts';
import { validateExplainerOutput } from '../src/engine/explainerValidator.ts';
import {
  sanitizeDraftAppInput,
  sanitizeExplainInput,
} from '../src/engine/inputSanitizer.ts';

loadDotenvIntoProcessEnv();
const envConfig = loadEnvConfig();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.resolve(__dirname, '../dist');

const isOffline =
  process.argv.includes('--offline') || process.env.DOMINO_OFFLINE === 'true';

const app = express();
app.set('trust proxy', 1);
const PORT = envConfig.port || 3001;
const aiProvider = createAiProvider();
const aiStartupConfig = aiProvider.getConfig();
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
  return scrubApiKey(str, aiProvider.getConfig().apiKey || '');
}

// ----------------------------------------------------
// GET /api/health
// ----------------------------------------------------
app.get('/api/health', (req, res) => {
  const cfg = aiProvider.getConfig();
  res.json({
    status: 'ok',
    aiConfigured: aiProvider.isConfigured(isOffline),
    breachConfigured: !isOffline,
    model: cfg.model,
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
    const unavailableResponse = () =>
      res.status(502).json({
        error: 'Breach check service is temporarily unavailable.',
      });

    let response = null;
    let lastErrorKind = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await fetch(endpoint, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': 'Domino-teaching-tool',
          },
          signal: AbortSignal.timeout(12000),
        });
        lastErrorKind = null;
        if (response.status >= 500 && response.status <= 599 && attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          continue;
        }
        break;
      } catch (err) {
        response = null;
        const errName = err && typeof err === 'object' && 'name' in err ? err.name : '';
        lastErrorKind = errName === 'TimeoutError' || errName === 'AbortError' ? 'timeout' : 'network';
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          continue;
        }
      }
    }

    if (!response) {
      console.warn(`[XPOSEDORNOT FAIL kind=${lastErrorKind || 'network'}]`);
      return unavailableResponse();
    }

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
      console.warn(`[XPOSEDORNOT FAIL kind=status status=${response.status}]`);
      return unavailableResponse();
    }

    let rawData;
    try {
      rawData = await response.json();
    } catch {
      console.warn('[XPOSEDORNOT FAIL kind=badjson]');
      return unavailableResponse();
    }

    const hasExpectedShape =
      rawData !== null &&
      typeof rawData === 'object' &&
      !Array.isArray(rawData) &&
      ('ExposedBreaches' in rawData || 'BreachesSummary' in rawData || 'PastesSummary' in rawData);
    if (!hasExpectedShape) {
      console.warn('[XPOSEDORNOT FAIL kind=unexpected-shape]');
      return unavailableResponse();
    }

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
// Checks outside AI service availability without revealing keys or key errors.
// ----------------------------------------------------
app.get('/api/selftest', async (req, res) => {
  const cfg = aiProvider.getConfig();
  if (!aiProvider.isConfigured(isOffline)) {
    return res.json({
      ok: false,
      httpStatus: 0,
      model: cfg.model,
      errorMessage: AI_UNAVAILABLE_MESSAGE,
      diagnosis: AI_UNAVAILABLE_MESSAGE,
    });
  }

  const aiRes = await aiProvider.chatCompletion({
    messages: [{ role: 'user', content: 'ping' }],
    maxTokens: 1,
    offline: isOffline,
  });

  if (aiRes.ok) {
    return res.json({
      ok: true,
      httpStatus: 200,
      model: aiRes.model,
      diagnosis: 'OK.',
    });
  }

  if (aiRes.status === 429) {
    return res.json({
      ok: false,
      httpStatus: 429,
      model: aiRes.model,
      errorMessage: AI_BUSY_MESSAGE,
      diagnosis: AI_BUSY_MESSAGE,
    });
  }

  return res.json({
    ok: false,
    httpStatus: 503,
    model: aiRes.model,
    errorMessage: AI_UNAVAILABLE_MESSAGE,
    diagnosis: AI_UNAVAILABLE_MESSAGE,
  });
});

// ----------------------------------------------------
// POST /api/draft-app
// Input hygiene: appName max 40 chars, letters/digits/space and . - & only.
// Returns source: "ai" ONLY when the AI responded and passed validation.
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

  if (aiProvider.isConfigured(isOffline)) {
    const aiRes = await aiProvider.chatCompletion({
      messages: buildDraftAppMessages({ appName, existingNodeIds }),
      maxTokens: 1024,
      offline: isOffline,
    });

    if (aiRes.status === 429) {
      return res.status(429).json({
        success: false,
        reason: 'ai_unavailable',
        error: AI_BUSY_MESSAGE,
      });
    }

    if (aiRes.ok && aiRes.content) {
      try {
        const parsed = JSON.parse(aiRes.content);
        const validation = validateAppDraft(parsed, existingNodeIds);
        if (validation.success && validation.data) {
          return res.json({
            success: true,
            draft: validation.data,
            source: 'ai',
          });
        }
      } catch {
        console.warn('[AI ERROR] status=invalid_json');
      }
    }
  }

  // Non-AI fallback: Return honest failure so frontend displays MANUAL entry form
  return res.json({
    success: false,
    reason: 'ai_unavailable',
    error: AI_UNAVAILABLE_MESSAGE,
  });
});

// ----------------------------------------------------
// POST /api/explain
// Input hygiene: attackType in 4 known, arrays max 10, items max 40 chars.
// Post-check on AI output: discard text if banned phrases or not 4-6 sentences.
// Source: "ai" for AI output; "builtin" for template output.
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

  // Attempt AI API generation first if configured
  if (aiProvider.isConfigured(isOffline)) {
    const aiRes = await aiProvider.chatCompletion({
      messages: buildExplainMessages({
        attackType,
        accountsFallen,
        accountsTotal,
        accountsPartial,
        exposedAppNames,
        topFixNames,
        language,
      }),
      maxTokens: 350,
      offline: isOffline,
    });

    if (aiRes.status === 429) {
      return res.status(429).json({
        success: false,
        reason: 'ai_unavailable',
        error: AI_BUSY_MESSAGE,
      });
    }

    if (aiRes.ok && aiRes.content) {
      const postCheck = validateExplainerOutput(aiRes.content, language);
      if (postCheck.valid) {
        return res.json({
          success: true,
          explanation: aiRes.content,
          source: 'ai',
        });
      }
      console.warn('[AI ERROR] status=post_check_failed');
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
      console.log(`Model configured: ${aiStartupConfig.model}`);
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
