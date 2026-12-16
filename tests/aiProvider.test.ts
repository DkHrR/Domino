import { describe, expect, it, vi } from 'vitest';
import {
  AI_BUSY_MESSAGE,
  AI_UNAVAILABLE_MESSAGE,
  buildDraftAppMessages,
  buildExplainMessages,
  createAiProvider,
} from '../server/aiProvider.js';

describe('NVIDIA OpenAI-compatible AI provider', () => {
  it('posts to NVIDIA_BASE_URL/chat/completions with Authorization header and model from env', async () => {
    const fakeKey = 'nvapi-FakeTestKeyForUnitTestOnly123456';
    const captured = { url: '', init: null as RequestInit | null };
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      captured.url = url;
      captured.init = init;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '  {"name":"Demo App"}  ' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const provider = createAiProvider({
      fetchImpl: fetchMock,
      getEnv: () => ({
        NVIDIA_API_KEY: fakeKey,
        NVIDIA_BASE_URL: 'https://custom.nvidia.example/v1/',
        NVIDIA_MODEL: 'meta/llama-3.3-70b-instruct',
      }),
    });

    const messages = buildDraftAppMessages({
      appName: 'Demo App',
      existingNodeIds: ['phone_number', 'primary_email'],
    });
    const res = await provider.chatCompletion({ messages, maxTokens: 1024 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(captured.url).toBe('https://custom.nvidia.example/v1/chat/completions');
    expect(captured.init?.method).toBe('POST');
    expect((captured.init?.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${fakeKey}`
    );
    expect((captured.init?.headers as Record<string, string>)['Content-Type']).toBe(
      'application/json'
    );

    const parsedBody = JSON.parse(String(captured.init?.body));
    expect(parsedBody.model).toBe('meta/llama-3.3-70b-instruct');
    expect(parsedBody.temperature).toBe(0.3);
    expect(parsedBody.max_tokens).toBe(1024);
    expect(parsedBody.stream).toBe(false);
    expect(parsedBody.messages[0].role).toBe('system');
    expect(parsedBody.messages[1].role).toBe('user');

    expect(res).toEqual({
      ok: true,
      status: 200,
      available: true,
      model: 'meta/llama-3.3-70b-instruct',
      content: '{"name":"Demo App"}',
    });
  });

  it('defaults NVIDIA_BASE_URL and NVIDIA_MODEL when omitted from env', async () => {
    const fakeKey = 'nvapi-FakeTestKeyDefaults1234567890';
    let seenUrl = '';
    let seenModel = '';
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      seenUrl = url;
      seenModel = JSON.parse(String(init.body)).model;
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'Four short sentences here.' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const provider = createAiProvider({
      fetchImpl: fetchMock,
      getEnv: () => ({ NVIDIA_API_KEY: fakeKey }),
    });

    const messages = buildExplainMessages({
      attackType: 'sim_swap',
      accountsFallen: 5,
      accountsTotal: 10,
      accountsPartial: 1,
      exposedAppNames: ['WhatsApp'],
      topFixNames: ['Primary Email 2FA'],
      language: 'en',
    });
    const res = await provider.chatCompletion({ messages, maxTokens: 350 });

    expect(seenUrl).toBe('https://integrate.api.nvidia.com/v1/chat/completions');
    expect(seenModel).toBe('meta/llama-3.3-70b-instruct');
    expect(res.ok).toBe(true);
  });

  it('returns busy message on HTTP 429 and logs only [AI ERROR] status=429', async () => {
    const fakeKey = 'nvapi-FakeSecretMustNeverBeLogged999';
    const logs: string[] = [];
    const fetchMock = vi.fn(async () => new Response('Rate limited', { status: 429 }));

    const provider = createAiProvider({
      fetchImpl: fetchMock,
      getEnv: () => ({ NVIDIA_API_KEY: fakeKey }),
      logger: { warn: (msg: string) => logs.push(msg) },
    });

    const res = await provider.chatCompletion({
      messages: [{ role: 'user', content: 'ping' }],
      maxTokens: 16,
    });

    expect(res.ok).toBe(false);
    expect(res.status).toBe(429);
    expect(res.error).toBe(AI_BUSY_MESSAGE);
    expect(logs).toEqual(['[AI ERROR] status=429']);
    expect(logs.join(' ')).not.toContain(fakeKey);
    expect(JSON.stringify(res)).not.toContain(fakeKey);
  });

  it('reports unavailable when NVIDIA_API_KEY is missing or empty without calling fetch', async () => {
    const fetchMock = vi.fn();

    const providerMissing = createAiProvider({
      fetchImpl: fetchMock,
      getEnv: () => ({}),
    });
    expect(providerMissing.isConfigured(false)).toBe(false);
    const resMissing = await providerMissing.chatCompletion({
      messages: [{ role: 'user', content: 'ping' }],
    });
    expect(resMissing.ok).toBe(false);
    expect(resMissing.error).toBe(AI_UNAVAILABLE_MESSAGE);

    const providerEmpty = createAiProvider({
      fetchImpl: fetchMock,
      getEnv: () => ({ NVIDIA_API_KEY: '   ' }),
    });
    expect(providerEmpty.isConfigured(false)).toBe(false);
    const resEmpty = await providerEmpty.chatCompletion({
      messages: [{ role: 'user', content: 'ping' }],
    });
    expect(resEmpty.ok).toBe(false);
    expect(resEmpty.error).toBe(AI_UNAVAILABLE_MESSAGE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps 401, 403, 500, and AbortError timeout to generic unavailable message without leaking key', async () => {
    const fakeKey = 'nvapi-FakeKeySecretLeakGuard12345678';
    const logs: string[] = [];
    const responses = [
      () => Promise.resolve(new Response(`Invalid ${fakeKey}`, { status: 401 })),
      () => Promise.resolve(new Response('Forbidden', { status: 403 })),
      () => Promise.resolve(new Response('Server error', { status: 500 })),
      () => {
        const err = new Error(`Timeout carrying ${fakeKey}`);
        err.name = 'AbortError';
        return Promise.reject(err);
      },
    ];
    let idx = 0;
    const provider = createAiProvider({
      fetchImpl: vi.fn(() => responses[idx++]()),
      getEnv: () => ({ NVIDIA_API_KEY: fakeKey }),
      logger: { warn: (msg: string) => logs.push(msg) },
    });

    for (let i = 0; i < 4; i++) {
      const res = await provider.chatCompletion({
        messages: [{ role: 'user', content: 'secret prompt here' }],
      });
      expect(res.ok).toBe(false);
      expect(res.error).toBe(AI_UNAVAILABLE_MESSAGE);
      expect(JSON.stringify(res)).not.toContain(fakeKey);
    }

    expect(logs).toEqual([
      '[AI ERROR] status=401',
      '[AI ERROR] status=403',
      '[AI ERROR] status=500',
      '[AI ERROR] status=timeout',
    ]);
    expect(logs.join(' ')).not.toContain(fakeKey);
    expect(logs.join(' ')).not.toContain('secret prompt');
  });

  it('enforces 30 requests per minute and AI_DAILY_LIMIT caps globally', async () => {
    let fakeNow = 1_000_000;
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const provider = createAiProvider({
      fetchImpl: fetchMock,
      getEnv: () => ({ NVIDIA_API_KEY: 'nvapi-FakeLimitKey1234567890', AI_DAILY_LIMIT: '32' }),
      now: () => fakeNow,
    });

    for (let i = 0; i < 30; i++) {
      const res = await provider.chatCompletion({ messages: [{ role: 'user', content: 'hi' }] });
      expect(res.ok).toBe(true);
    }

    const overMinute = await provider.chatCompletion({
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(overMinute.ok).toBe(false);
    expect(overMinute.status).toBe(429);
    expect(overMinute.error).toBe(AI_BUSY_MESSAGE);

    // Advance past 1-minute window; daily limit (32) allows 2 more then blocks
    fakeNow += 61 * 1000;
    for (let i = 0; i < 2; i++) {
      const res = await provider.chatCompletion({ messages: [{ role: 'user', content: 'hi' }] });
      expect(res.ok).toBe(true);
    }
    const overDay = await provider.chatCompletion({
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(overDay.ok).toBe(false);
    expect(overDay.status).toBe(429);
    expect(overDay.error).toBe(AI_BUSY_MESSAGE);
    expect(fetchMock).toHaveBeenCalledTimes(32);
  });
});
