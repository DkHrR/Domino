import { loadDotenvIntoProcessEnv, scrubApiKey } from '../server/env.js';
import { getNvidiaConfig } from '../server/aiProvider.js';

async function main() {
  loadDotenvIntoProcessEnv();
  const cfg = getNvidiaConfig(process.env);
  const key = cfg.apiKey;

  if (!key) {
    console.log('NVIDIA_API_KEY is not set.');
    console.log(`NVIDIA_MODEL (${cfg.model}) in /models list: skipped (no key)`);
    console.log('Chat HTTP status: 0');
    console.log('Reply (first 100 chars): ');
    process.exit(0);
  }

  // 1. GET ${NVIDIA_BASE_URL}/models and print only whether NVIDIA_MODEL is in the list
  try {
    const modelsRes = await fetch(`${cfg.baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
      },
      signal: AbortSignal.timeout(20000),
    });

    if (modelsRes.ok) {
      const modelsJson = await modelsRes.json();
      const ids = Array.isArray(modelsJson?.data)
        ? modelsJson.data.map((m) => m?.id).filter((id) => typeof id === 'string')
        : [];
      const found = ids.includes(cfg.model);
      console.log(`NVIDIA_MODEL (${cfg.model}) in /models list: ${found ? 'yes' : 'no'}`);
    } else {
      console.log(`NVIDIA_MODEL (${cfg.model}) in /models list: no (HTTP ${modelsRes.status})`);
    }
  } catch {
    console.log(`NVIDIA_MODEL (${cfg.model}) in /models list: no (network error)`);
  }

  // 2. One tiny chat call, printing only HTTP status and first 100 chars of reply
  let chatStatus = 0;
  let replyPreview = '';
  try {
    const chatRes = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        temperature: 0.3,
        max_tokens: 16,
        stream: false,
      }),
      signal: AbortSignal.timeout(20000),
    });
    chatStatus = chatRes.status;
    if (chatRes.ok) {
      const chatJson = await chatRes.json();
      const rawReply = String(chatJson?.choices?.[0]?.message?.content ?? '');
      replyPreview = scrubApiKey(rawReply, key).replace(/\s+/g, ' ').trim().slice(0, 100);
    }
  } catch {
    chatStatus = 0;
  }

  console.log(`Chat HTTP status: ${chatStatus}`);
  console.log(`Reply (first 100 chars): ${replyPreview}`);
}

main().catch((err) => {
  console.error(scrubApiKey(err?.message || 'check:ai failed', process.env.NVIDIA_API_KEY || ''));
  process.exit(1);
});
