import React from 'react';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBreachRouter } from '../server/index.js';
import {
  BREACH_CHECK_PRIVACY_SENTENCE,
  BREACH_NOT_FOUND_SENTENCE,
  checkEmailBreach,
  isPlausibleEmail,
  XPOSEDORNOT_OFFICIAL_HOME_URL,
} from '../src/utils/breachClient';
import { BreachCheckModal } from '../src/components/BreachCheckModal';
import { CascadeExplainActions } from '../src/components/CascadeExplainActions';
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

describe('XposedOrNot email breach check server & UI', () => {
  it('server/ has no email or request-body logging', () => {
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/index.js'), 'utf8');
    const logLines = serverSrc
      .split(/\r?\n/)
      .filter((line) => /console\./.test(line));
    for (const line of logLines) {
      expect(line).not.toMatch(/req\.body|candidate|email|rawData/);
    }
  });

  describe('server/index.js offline behavior', () => {
    const offlinePort = 10040;
    let offlineProc: ChildProcess | null = null;
    const tmpOfflineDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domino-xon-offline-'));

    beforeAll(async () => {
      offlineProc = spawn(process.execPath, ['server/index.js', '--offline'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: String(offlinePort),
          DOMINO_OFFLINE: 'true',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      await waitForServer(offlinePort);
    }, 15000);

    afterAll(() => {
      offlineProc?.kill();
      fs.rmSync(tmpOfflineDir, { recursive: true, force: true });
    });

    it('returns breachConfigured: false and 503 on --offline', async () => {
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
      expect(JSON.parse(offRes.body).error).toBe('Breach check is not available in offline mode.');
    });
  });

  describe('server/index.js XposedOrNot mock behavior, rate limit & no logging', () => {
    const serverPort = 10042;
    let mockXon: http.Server;
    let mockPort = 0;
    let proc: ChildProcess | null = null;
    let serverLogs = '';
    const lastRequestedPaths: string[] = [];

    beforeAll(async () => {
      mockXon = http.createServer((req, res) => {
        const rawUrl = req.url || '';
        lastRequestedPaths.push(rawUrl);
        const parsed = new URL(rawUrl, 'http://127.0.0.1');
        const addr = parsed.searchParams.get('email') || '';

        if (parsed.pathname !== '/v1/breach-analytics') {
          res.writeHead(404);
          res.end();
          return;
        }

        if (addr === 'notfound@example.com') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              BreachMetrics: null,
              BreachesSummary: { site: '' },
              ExposedBreaches: null,
              ExposedPastes: null,
              PasteMetrics: null,
              PastesSummary: { cnt: 0, domain: '', tmpstmp: '' },
            })
          );
          return;
        }

        if (addr === 'ratelimited@example.com') {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Rate limit exceeded' }));
          return;
        }

        if (addr === 'exposed@example.com') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              BreachMetrics: {
                risk: [{ risk_label: 'High', risk_score: 78 }],
              },
              ExposedBreaches: {
                breaches_details: [
                  {
                    breach: 'OlderService',
                    domain: 'older.example',
                    xposed_date: '2019',
                    xposed_data: 'Email addresses;Passwords',
                  },
                  {
                    breach: 'RecentService',
                    domain: 'recent.example',
                    xposed_date: '2025',
                    xposed_data: 'Email addresses;Phone numbers;Names',
                  },
                ],
              },
              PastesSummary: { cnt: 3, domain: 'pastebin.com', tmpstmp: '2024-01-01' },
            })
          );
          return;
        }

        res.writeHead(400);
        res.end();
      });

      await new Promise<void>((resolve) => mockXon.listen(0, '127.0.0.1', resolve));
      const address = mockXon.address();
      mockPort = typeof address === 'object' && address ? address.port : 0;

      proc = spawn(process.execPath, ['server/index.js'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: String(serverPort),
          XPOSEDORNOT_API_BASE_URL: `http://127.0.0.1:${mockPort}`,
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
      mockXon?.close();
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

    it('/api/health reports breachConfigured: true when online and GET /api/breach-check returns 405', async () => {
      const h = JSON.parse((await httpRequest(serverPort, '/api/health')).body);
      expect(h.breachConfigured).toBe(true);
      const getRes = await httpRequest(serverPort, '/api/breach-check', { method: 'GET' });
      expect(getRes.status).toBe(405);
    });

    it('rejects 400 without confirmOwn and 400 bad or >254-char email', async () => {
      const noConfirm = await postBreach('198.51.100.20', {
        email: 'exposed@example.com',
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

    it('calls /v1/breach-analytics?email=..., parses not-found and exposed metrics cleanly without returning email', async () => {
      const notFound = await postBreach('198.51.100.23', {
        email: 'notfound@example.com',
        confirmOwn: true,
      });
      expect(notFound.status).toBe(200);
      expect(lastRequestedPaths[lastRequestedPaths.length - 1]).toBe(
        '/v1/breach-analytics?email=notfound%40example.com'
      );
      expect(JSON.parse(notFound.body)).toEqual({
        found: false,
        breachCount: 0,
        breaches: [],
        pasteCount: 0,
        riskScore: null,
        riskLabel: null,
      });

      const exposed = await postBreach('198.51.100.24', {
        email: 'exposed@example.com',
        confirmOwn: true,
      });
      expect(exposed.status).toBe(200);
      expect(exposed.body).not.toContain('exposed@example.com');
      const data = JSON.parse(exposed.body);
      expect(data).toEqual({
        found: true,
        breachCount: 2,
        breaches: [
          {
            company: 'RecentService',
            date: '2025',
            dataExposed: ['Email addresses', 'Phone numbers', 'Names'],
          },
          {
            company: 'OlderService',
            date: '2019',
            dataExposed: ['Email addresses', 'Passwords'],
          },
        ],
        pasteCount: 3,
        riskScore: 78,
        riskLabel: 'High',
      });
    });

    it('maps upstream 429 to a friendly try-again-later message', async () => {
      const r429 = await postBreach('198.51.100.26', {
        email: 'ratelimited@example.com',
        confirmOwn: true,
      });
      expect(r429.status).toBe(429);
      expect(JSON.parse(r429.body).error.toLowerCase()).toContain('try again later');
    });

    it('rate-limits 6th request in 10 minutes per IP and never logs emails', async () => {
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
      expect(JSON.parse(res6.body).error.toLowerCase()).toContain('try again later');

      expect(serverLogs).not.toContain('notfound@example.com');
      expect(serverLogs).not.toContain('exposed@example.com');
      expect(serverLogs).not.toContain('ratelimited@example.com');
    });
  });

  describe('server/index.js global 20/hour and 80/day rate limits', () => {
    const globalLimitPort = 10043;
    let mockXon: http.Server;
    let mockPort = 0;
    let proc: ChildProcess | null = null;

    beforeAll(async () => {
      mockXon = http.createServer((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            BreachMetrics: null,
            BreachesSummary: { site: '' },
            ExposedBreaches: null,
            PastesSummary: { cnt: 0, domain: '', tmpstmp: '' },
          })
        );
      });
      await new Promise<void>((resolve) => mockXon.listen(0, '127.0.0.1', resolve));
      const addr = mockXon.address();
      mockPort = typeof addr === 'object' && addr ? addr.port : 0;

      proc = spawn(process.execPath, ['server/index.js'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: String(globalLimitPort),
          XPOSEDORNOT_API_BASE_URL: `http://127.0.0.1:${mockPort}`,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      await waitForServer(globalLimitPort);
    }, 15000);

    afterAll(() => {
      proc?.kill();
      mockXon?.close();
    });

    it('enforces 20 per hour global limit across distinct IPs and defines 80 per day global cap', async () => {
      const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/index.js'), 'utf8');
      expect(serverSrc).toContain('const BREACH_IP_MAX = 5;');
      expect(serverSrc).toContain('const BREACH_GLOBAL_HOUR_MAX = 20;');
      expect(serverSrc).toContain('const BREACH_GLOBAL_DAY_MAX = 80;');

      for (let i = 1; i <= 20; i++) {
        const payload = JSON.stringify({ email: 'notfound@example.com', confirmOwn: true });
        const res = await httpRequest(globalLimitPort, '/api/breach-check', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': String(Buffer.byteLength(payload)),
            'X-Forwarded-For': `203.0.113.${i}`,
          },
          body: payload,
        });
        expect(res.status).toBe(200);
      }

      const payload21 = JSON.stringify({ email: 'notfound@example.com', confirmOwn: true });
      const res21 = await httpRequest(globalLimitPort, '/api/breach-check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(payload21)),
          'X-Forwarded-For': '203.0.113.21',
        },
        body: payload21,
      });
      expect(res21.status).toBe(429);
      expect(JSON.parse(res21.body).error.toLowerCase()).toContain('try again later');
    });

    it('allows 80 requests across distinct IPs when hour window clears, then returns 429 on 81st due to 80/day limit', async () => {
      let currentMs = 1_700_000_000_000;
      let upstreamHits = 0;

      const dayMockUpstream = http.createServer((_req, res) => {
        upstreamHits += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            BreachMetrics: null,
            BreachesSummary: { site: '' },
            ExposedBreaches: null,
            PastesSummary: { cnt: 0, domain: '', tmpstmp: '' },
          })
        );
      });
      await new Promise<void>((resolve) => dayMockUpstream.listen(0, '127.0.0.1', resolve));
      const upstreamAddr = dayMockUpstream.address();
      const upstreamPort = typeof upstreamAddr === 'object' && upstreamAddr ? upstreamAddr.port : 0;

      const testApp = express();
      testApp.set('trust proxy', 1);
      testApp.use(express.json({ limit: '10kb' }));
      testApp.use(
        '/api/breach-check',
        createBreachRouter({
          offline: false,
          xposedOrNotBaseUrl: `http://127.0.0.1:${upstreamPort}`,
          now: () => currentMs,
        })
      );

      const appServer = http.createServer(testApp);
      await new Promise<void>((resolve) => appServer.listen(0, '127.0.0.1', resolve));
      const appAddr = appServer.address();
      const appPort = typeof appAddr === 'object' && appAddr ? appAddr.port : 0;

      try {
        for (let batch = 0; batch < 4; batch++) {
          for (let j = 1; j <= 20; j++) {
            const idx = batch * 20 + j;
            const payload = JSON.stringify({ email: 'notfound@example.com', confirmOwn: true });
            const res = await httpRequest(appPort, '/api/breach-check', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Content-Length': String(Buffer.byteLength(payload)),
                'X-Forwarded-For': `203.0.114.${idx}`,
              },
              body: payload,
            });
            expect(res.status).toBe(200);
          }
          // Advance 61 minutes so the 1-hour window clears while the 24-hour window retains all requests so far
          currentMs += 61 * 60 * 1000;
        }

        expect(upstreamHits).toBe(80);

        const payload81 = JSON.stringify({ email: 'notfound@example.com', confirmOwn: true });
        const res81 = await httpRequest(appPort, '/api/breach-check', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': String(Buffer.byteLength(payload81)),
            'X-Forwarded-For': '203.0.114.81',
          },
          body: payload81,
        });
        expect(res81.status).toBe(429);
        expect(JSON.parse(res81.body).error.toLowerCase()).toContain('try again later');
        expect(upstreamHits).toBe(80);
      } finally {
        appServer.close();
        dayMockUpstream.close();
      }
    });
  });

  describe('UI privacy text, own-email checkbox, offline hiding, and copy rules', () => {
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
    const simCascade = computeCascade(subGraph, { type: 'sim_swap' }, new Set());

    it('shows Check my own email button only when breachConfigured and email_hacked, hidden when offline or other attack', () => {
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
      expect(shown).toContain('Check my own email');

      const hiddenOffline = renderToStaticMarkup(
        React.createElement(CascadeExplainActions, {
          cascade: emailCascade,
          attack: { type: 'email_hacked' },
          aiMode: false,
          graph: subGraph,
          breachConfigured: false,
          onOpenBreachCheck: () => {},
        })
      );
      expect(hiddenOffline).not.toContain('Check my own email');

      const hiddenOtherAttack = renderToStaticMarkup(
        React.createElement(CascadeExplainActions, {
          cascade: simCascade,
          attack: { type: 'sim_swap' },
          aiMode: false,
          graph: subGraph,
          breachConfigured: true,
          onOpenBreachCheck: () => {},
        })
      );
      expect(hiddenOtherAttack).not.toContain('Check my own email');
    });
    it('renders XposedOrNot modal online with checkbox and attribution, and hides in offline mode', async () => {
      expect(isPlausibleEmail('alice@example.com')).toBe(true);
      expect(isPlausibleEmail('invalid')).toBe(false);
      expect(isPlausibleEmail('')).toBe(false);

      const unconfirmed = await checkEmailBreach('alice@example.com', false);
      expect(unconfirmed.ok).toBe(false);

      const onlineHtml = renderToStaticMarkup(
        React.createElement(BreachCheckModal, {
          isOpen: true,
          onClose: () => {},
          isOfflineMode: false,
        })
      );
      expect(onlineHtml).toContain('Email breach check');
      expect(onlineHtml).toContain(
        'The email you type is sent to XposedOrNot through this server. This server does not store it.'
      );
      expect(onlineHtml).toContain('This is my own email address');
      expect(onlineHtml).toContain('type="checkbox"');
      expect(onlineHtml).toContain('Check my email');
      expect(onlineHtml).toContain(XPOSEDORNOT_OFFICIAL_HOME_URL);
      expect(onlineHtml).toContain('XposedOrNot');

      // Hidden in offline mode
      const offlineHtml = renderToStaticMarkup(
        React.createElement(BreachCheckModal, {
          isOpen: true,
          onClose: () => {},
          isOfflineMode: true,
        })
      );
      expect(offlineHtml).toBe('');

      const modalSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/BreachCheckModal.tsx'),
        'utf8'
      );
      const clientSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/utils/breachClient.ts'),
        'utf8'
      );

      const allVisible = [
        BREACH_CHECK_PRIVACY_SENTENCE,
        BREACH_NOT_FOUND_SENTENCE,
        modalSrc,
        clientSrc,
      ]
        .join('\n')
        .replace(BREACH_NOT_FOUND_SENTENCE, '');
      for (const banned of ['hacked', '100%', 'safer', 'protected', 'protects', 'ensures', 'saves']) {
        expect(allVisible.toLowerCase()).not.toContain(banned);
      }
      expect(modalSrc).not.toMatch(/localStorage|sessionStorage/);
    });
  });
});
