import { loadEnvConfig, scrubApiKey, getAiDiagnosisLine } from '../server/env.js';

async function main() {
  const cfg = loadEnvConfig();
  const key = cfg.apiKey;
  const keyPresent = Boolean(key);
  const startsWithAIza = key.startsWith('AIza');

  console.log(`Key present: ${keyPresent ? 'yes' : 'no'}`);
  console.log(`Key length: ${key.length}`);
  console.log(`Starts with "AIza": ${startsWithAIza ? 'yes' : 'no'}`);
  console.log(`Model name from .env: ${cfg.model}`);
  if (cfg.warning) {
    console.log(`Warning: ${cfg.warning}`);
  }

  if (!keyPresent) {
    const diag = getAiDiagnosisLine({
      ok: false,
      httpStatus: 0,
      errorMessage: 'No key configured',
    });
    console.log('Available generateContent models: (skipped - no key)');
    console.log('generateContent HTTP status: 0');
    console.log('Google error status: none');
    console.log('Google error reason: none');
    console.log(`Diagnosis: ${diag}`);
    process.exit(0);
  }

  // 1. GET models (key sent in x-goog-api-key header, never in URL)
  let modelIds = [];
  try {
    const modelsRes = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: { 'x-goog-api-key': key },
      signal: AbortSignal.timeout(7000),
    });
    if (modelsRes.ok) {
      const modelsJson = await modelsRes.json();
      modelIds = (modelsJson.models || [])
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter(Boolean);
      console.log(`Available generateContent models (${modelIds.length}): ${modelIds.join(', ') || '(none)'}`);
    } else {
      const raw = scrubApiKey(await modelsRes.text(), key);
      console.log(`Available generateContent models: failed (HTTP ${modelsRes.status}) ${raw.slice(0, 120).replace(/\s+/g, ' ')}`);
    }
  } catch (err) {
    console.log(`Available generateContent models: error (${scrubApiKey(err?.message || String(err), key)})`);
  }

  // 2. Tiny generateContent call with configured model (key in x-goog-api-key header, never in URL)
  let httpStatus = 0;
  let errorStatus = '';
  let errorReason = '';
  let errorMessage = '';
  let ok = false;

  try {
    const genRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'ping' }] }],
          generationConfig: { maxOutputTokens: 1 },
        }),
        signal: AbortSignal.timeout(7000),
      }
    );
    httpStatus = genRes.status;
    ok = genRes.ok;
    if (!genRes.ok) {
      const raw = scrubApiKey(await genRes.text(), key);
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed.error?.status === 'string') errorStatus = parsed.error.status;
        if (typeof parsed.error?.message === 'string') errorMessage = parsed.error.message;
        if (Array.isArray(parsed.error?.details)) {
          const detail = parsed.error.details.find((d) => typeof d?.reason === 'string');
          if (detail) errorReason = detail.reason;
        }
      } catch {
        errorMessage = raw.slice(0, 150);
      }
    }
  } catch (err) {
    httpStatus = 0;
    errorMessage = scrubApiKey(err?.message || String(err), key);
  }

  console.log(`generateContent HTTP status: ${httpStatus}`);
  console.log(`Google error status: ${errorStatus || 'none'}`);
  console.log(`Google error reason: ${errorReason || 'none'}`);
  const diagnosis = getAiDiagnosisLine({ ok, httpStatus, errorStatus, errorReason, errorMessage });
  console.log(`Diagnosis: ${scrubApiKey(diagnosis, key)}`);
}

main().catch((err) => {
  console.error(scrubApiKey(err?.message || String(err)));
  process.exit(1);
});
