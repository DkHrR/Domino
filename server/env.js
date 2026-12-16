import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');

/**
 * Scrubs any configured API key and common key token formats from text.
 */
export function scrubApiKey(text, configuredKey = '') {
  if (!text) return '';
  let out = String(text);
  if (configuredKey && configuredKey.length > 0) {
    out = out.split(configuredKey).join('[REDACTED]');
  }
  out = out.replace(/nvapi-[0-9A-Za-z_-]+/g, '[REDACTED]');
  out = out.replace(/AIza[0-9A-Za-z_-]+/g, '[REDACTED]');
  return out;
}

/**
 * Strips matching surrounding single or double quotes after trimming whitespace and CR.
 */
function cleanEnvValue(raw) {
  let val = String(raw ?? '').replace(/\r/g, '').trim();
  if (
    (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
    (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

/**
 * Parses raw .env file contents:
 * - strips UTF-8 BOM
 * - handles CRLF and LF
 * - trims whitespace and CR
 * - strips matching surrounding quotes
 */
export function parseEnvText(rawText) {
  const result = {};
  if (!rawText) return result;
  const clean = String(rawText).replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.replace(/\r/g, '').trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = cleanEnvValue(trimmed.slice(eqIdx + 1));
    if (key) {
      result[key] = val;
    }
  }
  return result;
}

/**
 * Checks whether an NVIDIA API key is empty or looks like a placeholder.
 */
export function getKeyWarning(apiKey) {
  if (!apiKey) {
    return 'NVIDIA_API_KEY is empty in .env.';
  }
  if (/your|paste|xxx|changeme/i.test(apiKey)) {
    return 'NVIDIA_API_KEY in .env looks like a placeholder.';
  }
  if (apiKey.length < 30) {
    return `NVIDIA_API_KEY in .env is shorter than 30 characters (length ${apiKey.length}).`;
  }
  return null;
}

/**
 * Loads .env variables into process.env without overriding already-set variables.
 */
export function loadDotenvIntoProcessEnv(rootDir = PROJECT_ROOT) {
  const envPath = path.join(rootDir, '.env');
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  const parsed = parseEnvText(raw);
  for (const [k, v] of Object.entries(parsed)) {
    if (process.env[k] === undefined) {
      process.env[k] = v;
    }
  }
}

/**
 * Loads NVIDIA_API_KEY and NVIDIA_MODEL from process.env or <rootDir>/.env regardless of process.cwd().
 */
export function loadEnvConfig(rootDir = PROJECT_ROOT) {
  const envPath = path.join(rootDir, '.env');
  let parsed = {};
  let fileExists = false;

  if (fs.existsSync(envPath)) {
    fileExists = true;
    const raw = fs.readFileSync(envPath, 'utf8');
    parsed = parseEnvText(raw);
  }

  const apiKey = cleanEnvValue(process.env.NVIDIA_API_KEY ?? '') || parsed.NVIDIA_API_KEY || '';
  const model =
    cleanEnvValue(process.env.NVIDIA_MODEL ?? '') ||
    parsed.NVIDIA_MODEL ||
    'meta/llama-3.3-70b-instruct';
  const baseUrl = (
    cleanEnvValue(process.env.NVIDIA_BASE_URL ?? '') ||
    parsed.NVIDIA_BASE_URL ||
    'https://integrate.api.nvidia.com/v1'
  ).replace(/\/+$/, '');
  const port = cleanEnvValue(process.env.PORT ?? '') || parsed.PORT || '3001';
  const xposedOrNotApiBaseUrl = (
    cleanEnvValue(process.env.XPOSEDORNOT_API_BASE_URL ?? '') || 'https://api.xposedornot.com'
  ).replace(/\/+$/, '');
  const warning = getKeyWarning(apiKey);

  return {
    envPath,
    fileExists,
    apiKey,
    model,
    baseUrl,
    port,
    xposedOrNotApiBaseUrl,
    warning,
  };
}

export function sliceExistingNodeIdsForServer(existingNodeIds = []) {
  return Array.isArray(existingNodeIds) ? existingNodeIds.slice(0, 30) : [];
}

/**
 * Plain-English one-line diagnosis matching Step 10b B2.
 */
export function getAiDiagnosisLine({ ok, httpStatus, errorStatus, errorReason, errorMessage }) {
  if (ok || httpStatus === 200) {
    return 'OK.';
  }

  const reason = String(errorReason || '').toUpperCase();
  const status = String(errorStatus || '').toUpperCase();
  const msg = String(errorMessage || '').toLowerCase();

  if (
    reason === 'API_KEY_INVALID' ||
    reason === 'API_KEY_EXPIRED' ||
    status === 'UNAUTHENTICATED' ||
    /api[ _-]?key.*not valid|invalid api key|api_key_invalid|api key expired/.test(msg)
  ) {
    return 'Key rejected: create a new key in an outside AI service, paste it with no quotes or spaces as NVIDIA_API_KEY=, restart.';
  }

  if (httpStatus === 403 || status === 'PERMISSION_DENIED') {
    return 'Key restricted, or the API is not enabled for its project.';
  }

  if (httpStatus === 404 || reason === 'MODEL_NOT_FOUND' || status === 'NOT_FOUND') {
    return 'Model not available to this key: use one of the IDs listed above in NVIDIA_MODEL.';
  }

  if (httpStatus === 429 || status === 'RESOURCE_EXHAUSTED' || reason === 'RATE_LIMIT_EXCEEDED') {
    return 'Quota or rate limit reached: wait and retry.';
  }

  if (httpStatus === 0) {
    return 'No reply: network, firewall or proxy. Try a phone hotspot.';
  }

  return `The outside AI service error (HTTP ${httpStatus}).`;
}
