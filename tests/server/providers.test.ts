import { loadConfig } from '../../src/server/config';
import { ProviderError } from '../../src/server/providers/types';
import { createOpenAICompatibleProvider } from '../../src/server/providers/openaiCompatible';
import { createAnthropicProvider } from '../../src/server/providers/anthropic';
import { buildProviders, listProviderStatus } from '../../src/server/providers/registry';
import { estimateCostUsd } from '../../src/server/providers/pricing';

const models = { classifier: 'small', responder: 'big' };

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { fn, calls, body: () => JSON.parse(String(calls[0].init.body)) };
}

const okBody = { choices: [{ message: { content: 'oi' } }], usage: { prompt_tokens: 10, completion_tokens: 2 } };

function groq(fetchImpl: typeof fetch) {
  return createOpenAICompatibleProvider({ name: 'groq', baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'k', models, fetchImpl });
}

test('openai-compatible: envia modelo do tier e lê texto e uso', async () => {
  const f = fakeFetch(200, okBody);
  const r = await groq(f.fn).complete({ tier: 'responder', messages: [{ role: 'user', content: 'olá' }] });
  expect(f.calls[0].url).toBe('https://api.groq.com/openai/v1/chat/completions');
  expect((f.calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer k');
  expect(f.body().model).toBe('big');
  expect(f.body().messages).toEqual([{ role: 'user', content: 'olá' }]);
  expect(r).toEqual({ text: 'oi', model: 'big', usage: { inputTokens: 10, outputTokens: 2 } });
});

test('openai-compatible: json=true envia response_format json_object e usa modelo classificador', async () => {
  const f = fakeFetch(200, okBody);
  await groq(f.fn).complete({ tier: 'classifier', json: true, messages: [{ role: 'user', content: 'x' }] });
  expect(f.body().response_format).toEqual({ type: 'json_object' });
  expect(f.body().model).toBe('small');
});

test('HTTP 429 vira ProviderError transient com status 429', async () => {
  const err = await groq(fakeFetch(429, { error: 'rate' }).fn).complete({ tier: 'responder', messages: [] }).catch((e) => e);
  expect(err).toBeInstanceOf(ProviderError);
  expect(err).toMatchObject({ provider: 'groq', kind: 'http', status: 429, transient: true });
});

test('HTTP 400 vira ProviderError não transient', async () => {
  const err = await groq(fakeFetch(400, { error: 'bad' }).fn).complete({ tier: 'responder', messages: [] }).catch((e) => e);
  expect(err).toMatchObject({ kind: 'http', status: 400, transient: false });
});

test('fetch rejeitado vira ProviderError kind network transient', async () => {
  const fn = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
  const err = await groq(fn).complete({ tier: 'responder', messages: [] }).catch((e) => e);
  expect(err).toMatchObject({ kind: 'network', transient: true });
});

test('abort vira ProviderError kind timeout não transient', async () => {
  const fn = (async () => { throw new DOMException('aborted', 'AbortError'); }) as unknown as typeof fetch;
  const err = await groq(fn).complete({ tier: 'responder', messages: [] }).catch((e) => e);
  expect(err).toMatchObject({ kind: 'timeout', transient: false });
});

test('200 com conteúdo vazio ou só espaços vira ProviderError kind empty', async () => {
  for (const content of ['', '   ', null]) {
    const err = await groq(fakeFetch(200, { choices: [{ message: { content } }] }).fn)
      .complete({ tier: 'responder', messages: [] }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.kind).toBe('empty');
  }
});

test('anthropic: system vai no campo system, papéis consecutivos são unidos, lê content e usage', async () => {
  const f = fakeFetch(200, { content: [{ type: 'text', text: 'olá' }], usage: { input_tokens: 7, output_tokens: 3 } });
  const p = createAnthropicProvider({ apiKey: 'ak', models, fetchImpl: f.fn });
  const r = await p.complete({
    tier: 'responder',
    messages: [
      { role: 'system', content: 'regras' },
      { role: 'user', content: 'a' },
      { role: 'user', content: 'b' },
      { role: 'assistant', content: 'c' },
    ],
  });
  expect(f.calls[0].url).toBe('https://api.anthropic.com/v1/messages');
  const h = f.calls[0].init.headers as Record<string, string>;
  expect(h['x-api-key']).toBe('ak');
  expect(h['anthropic-version']).toBe('2023-06-01');
  expect(f.body().system).toBe('regras');
  expect(f.body().model).toBe('big');
  expect(f.body().messages).toEqual([{ role: 'user', content: 'a\n\nb' }, { role: 'assistant', content: 'c' }]);
  expect(r).toEqual({ text: 'olá', model: 'big', usage: { inputTokens: 7, outputTokens: 3 } });
  expect(p.name).toBe('anthropic');
});

test('buildProviders respeita ordem e ignora provedores sem chave', () => {
  const c = loadConfig({ PROVIDER_ORDER: 'gemini,groq,openai', GROQ_API_KEY: 'a', GEMINI_API_KEY: 'b' });
  expect(buildProviders(c).map((p) => p.name)).toEqual(['gemini', 'groq']);
});

test('listProviderStatus lista todos na ordem com enabled', () => {
  const c = loadConfig({ GROQ_API_KEY: 'a' });
  expect(listProviderStatus(c)).toEqual([
    { name: 'groq', enabled: true }, { name: 'gemini', enabled: false },
    { name: 'openai', enabled: false }, { name: 'anthropic', enabled: false },
  ]);
});

test('estimateCostUsd', () => {
  expect(estimateCostUsd('gpt-4o-mini', { inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBeCloseTo(0.75);
  expect(estimateCostUsd('desconhecido', { inputTokens: 5, outputTokens: 5 })).toBe(0);
});

test('reasoning_effort configurado é enviado; sem configuração o campo não vai', async () => {
  const f = fakeFetch(200, okBody);
  await createOpenAICompatibleProvider({ name: 'gemini', baseUrl: 'https://g', apiKey: 'k', models, reasoningEffort: 'low', fetchImpl: f.fn })
    .complete({ tier: 'responder', messages: [] });
  expect(f.body().reasoning_effort).toBe('low');
  const f2 = fakeFetch(200, okBody);
  await groq(f2.fn).complete({ tier: 'responder', messages: [] });
  expect(f2.body().reasoning_effort).toBeUndefined();
});

test('buildProviders repassa o reasoning effort da configuração', async () => {
  const calls: string[] = [];
  const fn = (async (_url: string, init: RequestInit) => {
    calls.push(String(init.body));
    return new Response(JSON.stringify(okBody), { status: 200 });
  }) as unknown as typeof fetch;
  const [p] = buildProviders(loadConfig({ GROQ_API_KEY: 'a' }), fn);
  await p.complete({ tier: 'classifier', messages: [] });
  expect(JSON.parse(calls[0]).reasoning_effort).toBe('low');
});
