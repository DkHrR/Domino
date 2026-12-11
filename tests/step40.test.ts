import React from 'react';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../server/env.js';
import { CascadeExplainActions } from '../src/components/CascadeExplainActions';
import {
  BREACH_CHECK_PRIVACY_SENTENCE,
  BREACH_NOT_FOUND_SENTENCE,
  BREACH_OWNERSHIP_STATEMENT,
  checkEmailBreach,
  isPlausibleEmail,
} from '../src/utils/breachClient';
import { BreachCheckModal } from '../src/components/BreachCheckModal';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade } from '../src/engine/cascade';

function httpRequest(
  port: number,
  urlPath: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method: options.method || 'GET',
        headers: options.headers || {},
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode || 0, headers: res.headers, body });
        });
      }
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

async function waitForServer(port: number) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    try {
      const res = await httpRequest(port, '/api/health');
      if (res.status === 200) return;
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for server on port ${port}`);
}

describe('Step 40: Optional HIBP breach check server & UI', () => {
  it('reads HIBP_API_KEY from process.env first, then .env', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domino-hibp-env-'));
    const prevKey = process.env.HIBP_API_KEY;
    try {
      fs.writeFileSync(path.join(tmpDir, '.env'), 'HIBP_API_KEY=from_dotenv_value\n', 'utf8');
      process.env.HIBP_API_KEY = 'from_process_env_value';
      expect(loadEnvConfig(tmpDir).hibpApiKey).toBe('from_process_env_value');

      delete process.env.HIBP_API_KEY;
      expect(loadEnvConfig(tmpDir).hibpApiKey).toBe('from_dotenv_value');
    } finally {
      if (prevKey === undefined) {
        delete process.env.HIBP_API_KEY;
      } else {
        process.env.HIBP_API_KEY = prevKey;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('.env.example defines empty HIBP_API_KEY= and server/ has no email or key logging', () => {
    const example = fs.readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf8');
    expect(example).toMatch(/^HIBP_API_KEY=$/m);

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/index.js'), 'utf8');
    const logLines = serverSrc
      .split(/\r?\n/)
      .filter((line) => /console\./.test(line));
    for (const line of logLines) {
      expect(line).not.toMatch(/req\.body|candidate|email|HIBP_API_KEY/);
    }
  });

  describe('server/index.js offline and no-key 503 behavior', () => {
    const offlinePort = 10040;
    const noKeyPort = 10041;
    let offlineProc: ChildProcess | null = null;
    let noKeyProc: ChildProcess | null = null;
    const tmpNoKeyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domino-nokey-'));

    beforeAll(async () => {
      offlineProc = spawn(process.execPath, ['server/index.js', '--offline'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: String(offlinePort),
          DOMINO_OFFLINE: 'true',
          HIBP_API_KEY: 'test_hibp_should_be_ignored_offline',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      // Run a server where neither process.env nor cwd .env sets HIBP_API_KEY?
      // loadEnvConfig resolves PROJECT_ROOT from server/env.js; in local dev .env may have empty/no HIBP_API_KEY,
      // and process.env.HIBP_API_KEY='' falls back to .env (which also has no real key).
      const cleanEnv: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production', PORT: String(noKeyPort) };
      delete cleanEnv.HIBP_API_KEY;
      delete cleanEnv.DOMINO_OFFLINE;
      noKeyProc = spawn(process.execPath, ['server/index.js'], {
        cwd: process.cwd(),
        env: cleanEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      await waitForServer(offlinePort);
      await waitForServer(noKeyPort);
    }, 15000);

    afterAll(() => {
      offlineProc?.kill();
      noKeyProc?.kill();
      fs.rmSync(tmpNoKeyDir, { recursive: true, force: true });
    });

    it('returns breachConfigured: false and 503 on --offline and when unconfigured', async () => {
      const offHealth = JSON.parse((await httpRequest(offlinePort, '/api/health')).body);
      expect(offHealth.breachConfigured).toBe(false);
      expect(offHealth.offline).toBe(true);

      const payload = JSON.stringify({ email: 'user@example.com', confirmOwn: true });
      const offRes = await httpRequest(offlinePort, '/api/breach-check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(payload)),
          'X-Forwarded-For': '198.51.100.10',
        },
        body: payload,
      });
      expect(offRes.status).toBe(503);
      expect(JSON.parse(offRes.body).error).toBe('Breach check is not available in this version.');

      const noKeyHealth = JSON.parse((await httpRequest(noKeyPort, '/api/health')).body);
      expect(noKeyHealth.breachConfigured).toBe(false);
      const noKeyRes = await httpRequest(noKeyPort, '/api/breach-check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(payload)),
          'X-Forwarded-For': '198.51.100.11',
        },
        body: payload,
      });
      expect(noKeyRes.status).toBe(503);
      expect(JSON.parse(noKeyRes.body).error).toBe('Breach check is not available in this version.');
    });
  });

  describe('server/index.js HIBP v3 mock behavior, filtering, rate limit & no logging', () => {
    const serverPort = 10042;
    const fakeKey = '0123456789abcdef0123456789abcdef';
    let mockHibp: http.Server;
    let mockPort = 0;
    let proc: ChildProcess | null = null;
    let serverLogs = '';
    const lastCapturedHeaders: Array<http.IncomingHttpHeaders> = [];

    beforeAll(async () => {
      mockHibp = http.createServer((req, res) => {
        lastCapturedHeaders.push(req.headers);
        const rawUrl = req.url || '';
        const encoded = rawUrl.split('/api/v3/breachedaccount/')[1]?.split('?')[0] || '';
        const addr = decodeURIComponent(encoded);

        if (addr === 'notfound@example.com') {
          res.writeHead(404);
          res.end();
          return;
        }
        if (addr === 'ratelimited@example.com') {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ statusCode: 429, message: 'Rate limit exceeded' }));
          return;
        }
        if (addr === 'badkey@example.com') {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ statusCode: 401, message: 'Access denied due to invalid hibp-api-key' }));
          return;
        }
        if (addr === 'onlysensitive@example.com') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify([
              {
                Title: 'Secret Sensitive Breach',
                BreachDate: '2024-01-01',
                IsSensitive: true,
                DataClasses: ['Email addresses', 'Passwords'],
              },
            ])
          );
          return;
        }
        if (addr === 'manybreaches@example.com') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify([
              { Title: 'Sensitive Breach Drop', BreachDate: '2025-02-01', IsSensitive: true, DataClasses: ['Passwords'] },
              { Title: 'Oldest Breach', BreachDate: '2018-03-10', IsSensitive: false, DataClasses: ['Email addresses'] },
              { Title: 'Breach Two', BreachDate: '2020-05-12', IsSensitive: false, DataClasses: ['Email addresses'] },
              { Title: 'Breach Three', BreachDate: '2021-06-15', IsSensitive: false, DataClasses: ['Email addresses'] },
              { Title: 'Breach Four', BreachDate: '2022-07-18', IsSensitive: false, DataClasses: ['Email addresses'] },
              { Title: 'Breach Five', BreachDate: '2023-08-20', IsSensitive: false, DataClasses: ['Email addresses'] },
              {
                Title: 'Newest Breach',
                BreachDate: '2024-11-05',
                IsSensitive: false,
                DataClasses: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
                SecretField: 'should-not-pass-through',
              },
            ])
          );
          return;
        }
        res.writeHead(400);
        res.end();
      });

      await new Promise<void>((resolve) => mockHibp.listen(0, '127.0.0.1', resolve));
      const address = mockHibp.address();
      mockPort = typeof address === 'object' && address ? address.port : 0;

      proc = spawn(process.execPath, ['server/index.js'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: String(serverPort),
          HIBP_API_KEY: fakeKey,
          HIBP_API_BASE_URL: `http://127.0.0.1:${mockPort}`,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      proc.stdout?.on('data', (d) => {
        serverLogs += String(d);
      });
      proc.stderr?.on('data', (d) => {
        serverLogs += String(d);
      });

      await waitForServer(serverPort);
    }, 15000);

    afterAll(() => {
      proc?.kill();
      mockHibp?.close();
    });

    function postBreach(ip: string, bodyObj: unknown) {
      const payload = JSON.stringify(bodyObj);
      return httpRequest(serverPort, '/api/breach-check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(payload)),
          'X-Forwarded-For': ip,
        },
        body: payload,
      });
    }

    it('/api/health reports breachConfigured: true and GET /api/breach-check returns 405', async () => {
      const h = JSON.parse((await httpRequest(serverPort, '/api/health')).body);
      expect(h.breachConfigured).toBe(true);
      const getRes = await httpRequest(serverPort, '/api/breach-check', { method: 'GET' });
      expect(getRes.status).toBe(405);
    });

    it('rejects 400 without confirmOwn and 400 bad or >254-char email', async () => {
      const noConfirm = await postBreach('198.51.100.20', {
        email: 'manybreaches@example.com',
        confirmOwn: false,
      });
      expect(noConfirm.status).toBe(400);

      const badEmail = await postBreach('198.51.100.21', {
        email: 'not-an-email',
        confirmOwn: true,
      });
      expect(badEmail.status).toBe(400);

      const tooLongEmail = `${'a'.repeat(245)}@example.com`;
      expect(tooLongEmail.length).toBeGreaterThan(254);
      const longRes = await postBreach('198.51.100.22', {
        email: tooLongEmail,
        confirmOwn: true,
      });
      expect(longRes.status).toBe(400);
    });

    it('maps 404 -> found: false, drops IsSensitive breaches, caps 5 breaches & 6 dataClasses, and never returns key/email', async () => {
      const notFound = await postBreach('198.51.100.23', {
        email: 'notfound@example.com',
        confirmOwn: true,
      });
      expect(notFound.status).toBe(200);
      expect(JSON.parse(notFound.body)).toEqual({ found: false, count: 0, breaches: [] });

      // Verify HIBP headers sent
      const hdr = lastCapturedHeaders[lastCapturedHeaders.length - 1];
      expect(hdr['hibp-api-key']).toBe(fakeKey);
      expect(hdr['user-agent']).toBe('Domino-teaching-tool');

      // Only sensitive breaches -> dropped entirely -> found: false
      const onlySensitive = await postBreach('198.51.100.24', {
        email: 'onlysensitive@example.com',
        confirmOwn: true,
      });
      expect(onlySensitive.status).toBe(200);
      expect(JSON.parse(onlySensitive.body)).toEqual({ found: false, count: 0, breaches: [] });

      // Mixed breaches -> count excludes IsSensitive, capped at 5 newest, max 6 dataClasses, no raw fields/email/key
      const many = await postBreach('198.51.100.25', {
        email: 'manybreaches@example.com',
        confirmOwn: true,
      });
      expect(many.status).toBe(200);
      expect(many.body).not.toContain('manybreaches@example.com');
      expect(many.body).not.toContain(fakeKey);
      expect(many.body).not.toContain('Sensitive Breach Drop');
      expect(many.body).not.toContain('SecretField');
      const data = JSON.parse(many.body);
      expect(data.found).toBe(true);
      expect(data.count).toBe(6); // 6 non-sensitive (7 total minus 1 sensitive)
      expect(data.breaches).toHaveLength(5);
      expect(data.breaches[0]).toEqual({
        title: 'Newest Breach',
        year: 2024,
        dataClasses: ['A', 'B', 'C', 'D', 'E', 'F'],
      });
    });

    it('maps HIBP 429 and 401 to plain messages without revealing the key', async () => {
      const r429 = await postBreach('198.51.100.26', {
        email: 'ratelimited@example.com',
        confirmOwn: true,
      });
      expect(r429.status).toBe(429);
      expect(JSON.parse(r429.body).error).toBe('Too many checks right now, try again in a minute');
      expect(r429.body).not.toContain(fakeKey);

      const r401 = await postBreach('198.51.100.27', {
        email: 'badkey@example.com',
        confirmOwn: true,
      });
      expect(r401.status).toBe(502);
      expect(r401.body).not.toContain(fakeKey);
      expect(r401.body.toLowerCase()).not.toContain('key');
      expect(r401.body).not.toContain('401');
    });

    it('rate-limits 6th request in 10 minutes per IP and never logs emails or keys', async () => {
      const ip = '198.51.100.28';
      for (let i = 1; i <= 5; i++) {
        const res = await postBreach(ip, {
          email: 'notfound@example.com',
          confirmOwn: true,
        });
        expect(res.status).toBe(200);
      }
      const res6 = await postBreach(ip, {
        email: 'notfound@example.com',
        confirmOwn: true,
      });
      expect(res6.status).toBe(429);

      // Verify zero emails or fakeKey leaked in server logs
      expect(serverLogs).not.toContain('notfound@example.com');
      expect(serverLogs).not.toContain('manybreaches@example.com');
      expect(serverLogs).not.toContain('badkey@example.com');
      expect(serverLogs).not.toContain(fakeKey);
    });
  });

  describe('UI button visibility, client validation, and copy rules', () => {
    const fullGraph = servicesData as ServiceGraphData;
    const subGraph = subsetGraph(fullGraph, [
      'whatsapp',
      'instagram',
      'facebook',
      'phonepe',
      'google_pay',
      'amazon',
      'netflix',
      'linkedin',
      'telegram',
    ]);
    const emailCascade = computeCascade(subGraph, { type: 'email_hacked' }, new Set());

    it('does not render an HIBP button inside CascadeExplainActions after HIBP section removal', () => {
      const shown = renderToStaticMarkup(
        React.createElement(CascadeExplainActions, {
          cascade: emailCascade,
          attack: { type: 'email_hacked' },
          aiMode: false,
          graph: subGraph,
          breachConfigured: true,
          onOpenBreachCheck: () => {},
        })
      );
      expect(shown).not.toContain('Check my own email with HIBP');
      expect(shown).not.toContain('Check my email');
    });

    it('renders simulated Email security check modal cleanly without HIBP section and obeys copy rules', async () => {
      expect(isPlausibleEmail('alice@example.com')).toBe(true);
      expect(isPlausibleEmail('invalid')).toBe(false);
      expect(isPlausibleEmail('')).toBe(false);

      const unconfirmed = await checkEmailBreach('alice@example.com', false);
      expect(unconfirmed.ok).toBe(false);

      const openModalHtml = renderToStaticMarkup(
        React.createElement(BreachCheckModal, { isOpen: true, onClose: () => {} })
      );
      expect(openModalHtml).toContain('Email security check');
      expect(openModalHtml).toContain('Simulated account');
      expect(openModalHtml).toContain('Email address');
      expect(openModalHtml).toContain('View result');
      expect(openModalHtml).toContain('Your entry stays on this device.');
      expect(openModalHtml).not.toContain('Check my own email with HIBP');
      expect(openModalHtml).not.toContain('Use HIBP test address');
      expect(openModalHtml).not.toContain('type="checkbox"');

      const modalSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/BreachCheckModal.tsx'),
        'utf8'
      );
      const clientSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/utils/breachClient.ts'),
        'utf8'
      );

      // Copy-rule verification on user-facing copy
      const allVisible = [
        BREACH_CHECK_PRIVACY_SENTENCE,
        BREACH_OWNERSHIP_STATEMENT,
        BREACH_NOT_FOUND_SENTENCE,
        modalSrc,
        clientSrc,
      ]
        .join('\n')
        .replace(BREACH_NOT_FOUND_SENTENCE, ''); // allow exact approved not-found sentence
      for (const banned of ['hacked', '100%', 'safer', 'protected', 'protects', 'ensures', 'saves', 'email_hacked']) {
        expect(allVisible.toLowerCase()).not.toContain(banned);
      }
      expect(modalSrc).not.toMatch(/localStorage|sessionStorage/);
    });
  });
});
