import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../server/env.js';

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

describe('Step 37: Render server hosting fix', () => {
  it('process.env.PORT takes precedence over .env PORT in loadEnvConfig', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domino-env-port-'));
    const prevPort = process.env.PORT;
    try {
      fs.writeFileSync(path.join(tmpDir, '.env'), 'PORT=3001\n', 'utf8');
      process.env.PORT = '10000';
      const cfg = loadEnvConfig(tmpDir);
      expect(cfg.port).toBe('10000');

      delete process.env.PORT;
      const fallbackCfg = loadEnvConfig(tmpDir);
      expect(fallbackCfg.port).toBe('3001');
    } finally {
      if (prevPort === undefined) {
        delete process.env.PORT;
      } else {
        process.env.PORT = prevPort;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  describe('server/index.js hosted origin, asset 404, and offline behavior', () => {
    const testPort = 10037;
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
          // wait for server startup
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

    it('serves / and /api/health in offline mode', async () => {
      const healthRes = await httpRequest(testPort, '/api/health');
      expect(healthRes.status).toBe(200);
      const health = JSON.parse(healthRes.body);
      expect(health).toMatchObject({ status: 'ok', aiConfigured: false, offline: true });

      const rootRes = await httpRequest(testPort, '/', {
        headers: { Host: 'domino-ai-81st.onrender.com', 'X-Forwarded-Proto': 'https' },
      });
      expect(rootRes.status).toBe(200);
      expect(rootRes.headers['content-type']).toContain('text/html');
    });

    it('allows same-origin Render requests to /assets/* and /api/explain while blocking foreign cross-origin requests', async () => {
      const distAssetsDir = path.resolve(process.cwd(), 'dist', 'assets');
      const jsAsset = fs.readdirSync(distAssetsDir).find((f) => /^index-.*\.js$/.test(f));
      expect(jsAsset).toBeDefined();

      const assetRes = await httpRequest(testPort, `/assets/${jsAsset}`, {
        headers: {
          Host: 'domino-ai-81st.onrender.com',
          Origin: 'https://domino-ai-81st.onrender.com',
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-For': '203.0.113.5',
        },
      });
      expect(assetRes.status).toBe(200);
      expect(assetRes.headers['content-type']).toContain('javascript');
      expect(assetRes.headers['access-control-allow-origin']).toBe('https://domino-ai-81st.onrender.com');

      const explainBody = JSON.stringify({
        attackType: 'sim_swap',
        accountsFallen: 10,
        accountsTotal: 10,
        accountsPartial: 0,
        exposedAppNames: ['Gmail'],
        topFixNames: ['Strong 2FA'],
        language: 'en',
      });

      const explainRes = await httpRequest(testPort, '/api/explain', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(explainBody)),
          Host: 'domino-ai-81st.onrender.com',
          Origin: 'https://domino-ai-81st.onrender.com',
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-For': '203.0.113.5',
        },
        body: explainBody,
      });
      expect(explainRes.status).toBe(200);
      const explainData = JSON.parse(explainRes.body);
      expect(explainData.success).toBe(true);
      expect(explainData.source).toBe('builtin');

      const foreignRes = await httpRequest(testPort, '/api/explain', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(explainBody)),
          Host: 'domino-ai-81st.onrender.com',
          Origin: 'https://evil.example',
        },
        body: explainBody,
      });
      expect(foreignRes.status).toBe(500);
    });

    it('returns 404 for missing /assets/* instead of index.html', async () => {
      const missingRes = await httpRequest(testPort, '/assets/does-not-exist-123.js');
      expect(missingRes.status).toBe(404);
      expect(missingRes.headers['content-type']).toContain('text/plain');
    });
  });
});
