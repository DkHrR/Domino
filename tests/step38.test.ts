import fs from 'fs';
import http from 'http';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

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

describe('Step 38: public-hosting hardening & page title', () => {
  it('index.html has updated teaching-model title and obeys copy rules', () => {
    const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    const match = html.match(/<title>([^<]+)<\/title>/i);
    expect(match).not.toBeNull();
    const title = match![1];
    expect(title).toBe('Domino: how one weak link spreads (a scam awareness teaching model)');
    const lower = title.toLowerCase();
    for (const banned of ['hacked', '100%', 'safe', 'safer', 'protected', 'protects', 'ensures', 'saves']) {
      expect(lower).not.toContain(banned);
    }
  });

  describe('server/index.js rate limit (20 per 10 min), 10 kB limit, and POST-only guards', () => {
    const testPort = 10038;
    let proc: ChildProcess | null = null;

    beforeAll(async () => {
      proc = spawn(process.execPath, ['server/index.js', '--offline'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: String(testPort),
          DOMINO_OFFLINE: 'true',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        try {
          const res = await httpRequest(testPort, '/api/health');
          if (res.status === 200) return;
        } catch {
          // wait for startup
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`Timed out waiting for server/index.js on port ${testPort}`);
    }, 12000);

    afterAll(() => {
      if (proc && !proc.killed) {
        proc.kill();
      }
    });

    it('rejects GET on /api/draft-app and /api/explain with JSON 405', async () => {
      for (const route of ['/api/draft-app', '/api/explain']) {
        const res = await httpRequest(testPort, route, {
          method: 'GET',
          headers: { 'X-Forwarded-For': '198.51.100.1' },
        });
        expect(res.status).toBe(405);
        expect(res.headers['content-type']).toContain('application/json');
        const json = JSON.parse(res.body);
        expect(typeof json.error).toBe('string');
      }
    });

    it('rejects request body over 10 kB with JSON 413', async () => {
      const oversized = JSON.stringify({
        attackType: 'sim_swap',
        pad: 'x'.repeat(12 * 1024),
      });
      const res = await httpRequest(testPort, '/api/explain', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(oversized)),
          'X-Forwarded-For': '198.51.100.2',
        },
        body: oversized,
      });
      expect(res.status).toBe(413);
      expect(res.headers['content-type']).toContain('application/json');
      const json = JSON.parse(res.body);
      expect(json.error).toContain('10 kB');
    });

    it('rate-limits the 21st POST request from the same IP with JSON 429', async () => {
      const explainBody = JSON.stringify({
        attackType: 'sim_swap',
        accountsFallen: 10,
        accountsTotal: 10,
        accountsPartial: 0,
        exposedAppNames: ['Gmail'],
        topFixNames: ['Strong 2FA'],
        language: 'en',
      });

      const headers = {
        'Content-Type': 'application/json',
        'Content-Length': String(Buffer.byteLength(explainBody)),
        'X-Forwarded-For': '198.51.100.3',
      };

      for (let i = 1; i <= 20; i++) {
        const res = await httpRequest(testPort, '/api/explain', {
          method: 'POST',
          headers,
          body: explainBody,
        });
        expect(res.status).toBe(200);
      }

      const res21 = await httpRequest(testPort, '/api/explain', {
        method: 'POST',
        headers,
        body: explainBody,
      });
      expect(res21.status).toBe(429);
      expect(res21.headers['content-type']).toContain('application/json');
      const json = JSON.parse(res21.body);
      expect(json.error).toContain('20 requests per 10 minutes');
    });
  });
});
