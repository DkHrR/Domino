import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';

const FAKE_KEY = 'fake-test-key';
const FAKE_EXPLAIN_REPLY =
  'Sim swap exposure spreads when one SIM receives reset codes. Your email and messaging apps can be reached quickly. Adding an authenticator app blocks this path. Check your carrier SIM PIN today.';
const FAKE_DRAFT_REPLY = JSON.stringify({
  name: 'Zerodha Kite',
  category: 'financial',
  resetVia: ['phone_otp', 'email_link'],
  supportedProtections: ['strong_2fa'],
  secondSecret: true,
  loggedInOnPhone: true,
});

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => {
      srv.close(() => resolve(true));
    });
    srv.listen(port, '127.0.0.1');
  });
}

function buildServerChildEnv(overrides) {
  const cleanEnv = { ...process.env };
  delete cleanEnv.NVIDIA_API_KEY;
  delete cleanEnv.NVIDIA_BASE_URL;
  delete cleanEnv.NVIDIA_MODEL;
  delete cleanEnv.AI_DAILY_LIMIT;
  delete cleanEnv.DOMINO_OFFLINE;
  return {
    ...cleanEnv,
    ...overrides,
  };
}

async function waitForServer(port, child, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (child.exitCode !== null) return false;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  const start = Date.now();
  while (child.exitCode === null && Date.now() - start < 3000) {
    await new Promise((r) => setTimeout(r, 50));
  }
  if (child.exitCode === null) {
    child.kill('SIGKILL');
  }
}

function recordResult(name, ok, detail = '') {
  const label = ok ? 'PASS' : 'FAIL';
  console.log(`${label}: ${name}${detail ? ` (${detail})` : ''}`);
  return ok;
}

async function main() {
  let upstreamMode = 'ok';
  const authChecks = [];
  const modelChecks = [];
  const danglingSockets = new Set();

  const upstreamServer = http.createServer((req, res) => {
    if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
      res.writeHead(404);
      res.end();
      return;
    }

    const authOk = req.headers.authorization === `Bearer ${FAKE_KEY}`;
    authChecks.push(authOk);

    let rawBody = '';
    req.on('data', (chunk) => {
      rawBody += chunk;
    });
    req.on('end', () => {
      let parsedBody = {};
      try {
        parsedBody = JSON.parse(rawBody || '{}');
      } catch {
        parsedBody = {};
      }
      const hasModel =
        typeof parsedBody.model === 'string' && parsedBody.model.trim().length > 0;
      modelChecks.push(hasModel);

      if (upstreamMode === 'hang') {
        danglingSockets.add(req.socket);
        return;
      }
      if (upstreamMode === '429') {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'rate limited' } }));
        return;
      }
      if (upstreamMode === '500') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'internal error' } }));
        return;
      }

      const userPrompt = String(parsedBody.messages?.[1]?.content || '');
      const isDraft = userPrompt.includes('Analyze the account recovery architecture');
      const replyContent = isDraft ? FAKE_DRAFT_REPLY : FAKE_EXPLAIN_REPLY;

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [{ message: { content: replyContent } }],
        })
      );
    });
  });

  const fakeUpstreamPort = await new Promise((resolve, reject) => {
    upstreamServer.once('error', reject);
    upstreamServer.listen(0, '127.0.0.1', () => {
      const addr = upstreamServer.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });

  let emptyChild = null;
  let fakeChild = null;
  let fakeServerPort = 0;
  let allPassed = true;
  const responseBodies = [];
  let serverLogs = '';

  try {
    // 1. Empty key case
    const emptyPort = await getFreePort();
    emptyChild = spawn(process.execPath, ['server/index.js'], {
      cwd: process.cwd(),
      env: buildServerChildEnv({
        PORT: String(emptyPort),
        NVIDIA_API_KEY: '',
        NVIDIA_BASE_URL: `http://127.0.0.1:${fakeUpstreamPort}`,
        AI_DAILY_LIMIT: '5',
      }),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    emptyChild.stdout.on('data', (d) => {
      serverLogs += String(d);
    });
    emptyChild.stderr.on('data', (d) => {
      serverLogs += String(d);
    });

    const emptyStarted = await waitForServer(emptyPort, emptyChild);
    const explainBody = {
      attackType: 'sim_swap',
      accountsFallen: 5,
      accountsTotal: 10,
      accountsPartial: 2,
      exposedAppNames: ['WhatsApp', 'Primary Email (Gmail)'],
      topFixNames: ['Two-step verification on primary email'],
      language: 'en',
    };
    const draftBody = {
      appName: 'Zerodha Kite',
      existingNodeIds: ['phone_number', 'primary_email', 'whatsapp'],
    };

    const emptyExplainRes = await fetch(`http://127.0.0.1:${emptyPort}/api/explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(explainBody),
    });
    const emptyExplainText = await emptyExplainRes.text();
    responseBodies.push(emptyExplainText);
    const emptyExplainJson = JSON.parse(emptyExplainText);

    const emptyDraftRes = await fetch(`http://127.0.0.1:${emptyPort}/api/draft-app`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draftBody),
    });
    const emptyDraftText = await emptyDraftRes.text();
    responseBodies.push(emptyDraftText);
    const emptyDraftJson = JSON.parse(emptyDraftText);

    await stopChild(emptyChild);
    emptyChild = null;

    // 2. Fake key case (AI_DAILY_LIMIT=5)
    fakeServerPort = await getFreePort();
    fakeChild = spawn(process.execPath, ['server/index.js'], {
      cwd: process.cwd(),
      env: buildServerChildEnv({
        PORT: String(fakeServerPort),
        NVIDIA_API_KEY: FAKE_KEY,
        NVIDIA_BASE_URL: `http://127.0.0.1:${fakeUpstreamPort}`,
        AI_DAILY_LIMIT: '5',
      }),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    fakeChild.stdout.on('data', (d) => {
      serverLogs += String(d);
    });
    fakeChild.stderr.on('data', (d) => {
      serverLogs += String(d);
    });

    const fakeStarted = await waitForServer(fakeServerPort, fakeChild);
    allPassed &&= recordResult('server starts', emptyStarted && fakeStarted);

    allPassed &&= recordResult(
      'with an empty key /api/explain returns the unavailable response',
      emptyExplainRes.status === 200 &&
        emptyExplainJson.source === 'builtin' &&
        emptyDraftJson.reason === 'ai_unavailable' &&
        authChecks.length === 0
    );

    // Req 1/5: /api/explain with fake key
    upstreamMode = 'ok';
    const fakeExplainRes = await fetch(`http://127.0.0.1:${fakeServerPort}/api/explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(explainBody),
    });
    const fakeExplainText = await fakeExplainRes.text();
    responseBodies.push(fakeExplainText);
    const fakeExplainJson = JSON.parse(fakeExplainText);

    if (authChecks[0] === false) {
      console.log('FAIL: Authorization header check (server used a key other than the fake one)');
      process.exitCode = 1;
      return;
    }

    allPassed &&= recordResult(
      'with the fake key /api/explain returns the fake reply',
      fakeExplainRes.status === 200 &&
        fakeExplainJson.success === true &&
        fakeExplainJson.source === 'ai' &&
        fakeExplainJson.explanation === FAKE_EXPLAIN_REPLY
    );

    // Req 2/5: /api/draft-app with fake key
    const fakeDraftRes = await fetch(`http://127.0.0.1:${fakeServerPort}/api/draft-app`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draftBody),
    });
    const fakeDraftText = await fakeDraftRes.text();
    responseBodies.push(fakeDraftText);
    const fakeDraftJson = JSON.parse(fakeDraftText);

    if (authChecks[authChecks.length - 1] === false) {
      console.log('FAIL: Authorization header check (server used a key other than the fake one)');
      process.exitCode = 1;
      return;
    }

    allPassed &&= recordResult(
      '/api/draft-app returns a validated draft',
      fakeDraftRes.status === 200 &&
        fakeDraftJson.success === true &&
        fakeDraftJson.source === 'ai' &&
        fakeDraftJson.draft?.id === 'zerodha_kite' &&
        fakeDraftJson.draft?.name === 'Zerodha Kite'
    );

    // Req 3/5: upstream 429
    upstreamMode = '429';
    const res429 = await fetch(`http://127.0.0.1:${fakeServerPort}/api/explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(explainBody),
    });
    const text429 = await res429.text();
    responseBodies.push(text429);
    const json429 = JSON.parse(text429);

    allPassed &&= recordResult(
      'upstream 429 gives HTTP 429 with "The AI is busy. Try again in a minute."',
      res429.status === 429 && json429.error === 'The AI is busy. Try again in a minute.'
    );

    // Req 4/5: upstream 500
    upstreamMode = '500';
    const res500 = await fetch(`http://127.0.0.1:${fakeServerPort}/api/draft-app`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draftBody),
    });
    const text500 = await res500.text();
    responseBodies.push(text500);
    const json500 = JSON.parse(text500);

    allPassed &&= recordResult(
      'upstream 500 gives "AI is not available right now"',
      res500.status === 200 &&
        json500.success === false &&
        json500.error === 'AI is not available right now'
    );

    const authAllTrue = authChecks.length > 0 && authChecks.every(Boolean);
    const modelAllTrue = modelChecks.length > 0 && modelChecks.every(Boolean);
    allPassed &&= recordResult(
      `Authorization check is ${authAllTrue} and model check is ${modelAllTrue}`,
      authAllTrue && modelAllTrue
    );

    // Req 5/5 (saturate AI_DAILY_LIMIT=5), then Req 6 (should hit daily limit)
    upstreamMode = 'ok';
    const res5 = await fetch(`http://127.0.0.1:${fakeServerPort}/api/explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(explainBody),
    });
    const text5 = await res5.text();
    responseBodies.push(text5);

    const res6 = await fetch(`http://127.0.0.1:${fakeServerPort}/api/explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(explainBody),
    });
    const text6 = await res6.text();
    responseBodies.push(text6);
    const json6 = JSON.parse(text6);

    const keyLeaked =
      responseBodies.some((b) => b.includes(FAKE_KEY)) || serverLogs.includes(FAKE_KEY);
    allPassed &&= recordResult(
      'fake-test-key never appears in any response body or in the server console output',
      !keyLeaked
    );

    allPassed &&= recordResult(
      '6th request of the day returns the busy message',
      res6.status === 429 && json6.error === 'The AI is busy. Try again in a minute.'
    );
  } finally {
    for (const sock of danglingSockets) {
      sock.destroy();
    }
    await stopChild(emptyChild);
    await stopChild(fakeChild);
    await new Promise((resolve) => upstreamServer.close(resolve));
  }

  const upstreamPortFree = await isPortFree(fakeUpstreamPort);
  const serverPortFree = fakeServerPort ? await isPortFree(fakeServerPort) : true;
  allPassed &&= recordResult(
    'both ports are free after shutdown',
    upstreamPortFree && serverPortFree,
    `upstreamFree=${upstreamPortFree}, serverFree=${serverPortFree}`
  );

  if (!allPassed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('FAIL: unhandled error', err?.message || String(err));
  process.exit(1);
});
