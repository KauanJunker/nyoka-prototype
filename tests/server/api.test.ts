import { buildApp } from '../../src/server/app';
import { loadConfig } from '../../src/server/config';
import { SessionStore } from '../../src/server/session/store';
import { LogBuffer } from '../../src/server/logging/logBuffer';
import type { Provider } from '../../src/server/providers/types';
import { fakeProvider } from './helpers';

const config = loadConfig({ GROQ_API_KEY: 'x', GEMINI_API_KEY: 'y', PROVIDER_TIMEOUT_MS: '300' });

async function app(providers: Provider[], extra: { sessions?: SessionStore } = {}) {
  return buildApp({ config, providers, logs: new LogBuffer(200, () => {}), ...extra });
}

const chat = (body: Record<string, unknown>, ip = '9.9.9.9') => ({
  method: 'POST' as const, url: '/api/chat', payload: body, remoteAddress: ip,
});

test('200 com partes e cabeçalho JSON', async () => {
  const a = await app([fakeProvider('groq', { respond: 'a---BREAK---b' }).provider]);
  const r = await a.inject(chat({ sessionId: 's1', text: 'oi' }));
  expect(r.statusCode).toBe(200);
  expect(r.headers['content-type']).toMatch(/application\/json/);
  expect(r.json()).toMatchObject({ parts: ['a', 'b'], provider: 'groq', mode: 'vendedor' });
});

test('todos os provedores falham → 503 com requestId e attempts, nunca 200', async () => {
  const a = await app([fakeProvider('groq', { respond: 'fail' }).provider]);
  const r = await a.inject(chat({ sessionId: 's1', text: 'oi' }));
  expect(r.statusCode).toBe(503);
  const body = r.json();
  expect(body.error).toBe('Nenhum provedor de IA respondeu. Sua conversa foi mantida; tente de novo.');
  expect(body.requestId).toBeTruthy();
  expect(body.attempts.length).toBeGreaterThan(0);
});

test('sem provedores → 503 "Nenhum provedor de IA configurado."', async () => {
  const a = await app([]);
  const r = await a.inject(chat({ sessionId: 's1', text: 'oi' }));
  expect(r.statusCode).toBe(503);
  expect(r.json().error).toBe('Nenhum provedor de IA configurado.');
});

test('texto vazio ou só espaços → 400', async () => {
  const a = await app([fakeProvider('groq', {}).provider]);
  for (const text of ['', '   \n ']) {
    const r = await a.inject(chat({ sessionId: 's1', text }));
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('Mensagem vazia.');
  }
});

test('texto com 1001 caracteres → 400; 1000 → 200', async () => {
  const a = await app([fakeProvider('groq', {}).provider]);
  const r = await a.inject(chat({ sessionId: 's1', text: 'a'.repeat(1001) }));
  expect(r.statusCode).toBe(400);
  expect(r.json().error).toBe('Mensagem muito longa (máximo 1000 caracteres).');
  expect((await a.inject(chat({ sessionId: 's1', text: 'a'.repeat(1000) }))).statusCode).toBe(200);
});

test('sessionId inválido ou corpo ausente → 400', async () => {
  const a = await app([fakeProvider('groq', {}).provider]);
  expect((await a.inject(chat({ sessionId: '../x', text: 'oi' }))).statusCode).toBe(400);
  expect((await a.inject(chat({ text: 'oi' }))).statusCode).toBe(400);
  expect((await a.inject({ method: 'POST', url: '/api/chat' })).statusCode).toBe(400);
});

test('31ª mensagem do mesmo IP → 429 com Retry-After', async () => {
  const a = await app([fakeProvider('groq', {}).provider]);
  for (let i = 0; i < 30; i++) expect((await a.inject(chat({ sessionId: `s${i}`, text: 'oi' }, '7.7.7.7'))).statusCode).toBe(200);
  const r = await a.inject(chat({ sessionId: 'sx', text: 'oi' }, '7.7.7.7'));
  expect(r.statusCode).toBe(429);
  expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
  expect(r.json().retryAfterSec).toBeGreaterThan(0);
});

test('duas mensagens simultâneas da mesma sessão → uma 200 e outra 409', async () => {
  const slow: Provider = {
    name: 'groq',
    complete: async (req) => {
      await new Promise((res) => setTimeout(res, 50));
      return { text: req.tier === 'classifier' ? '{"intent":"outro"}' : 'ok', model: 'm', usage: { inputTokens: 1, outputTokens: 1 } };
    },
  };
  const sessions = new SessionStore();
  const a = await app([slow], { sessions });
  const [r1, r2] = await Promise.all([a.inject(chat({ sessionId: 's1', text: 'um' })), a.inject(chat({ sessionId: 's1', text: 'dois' }))]);
  expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 409]);
  expect([r1, r2].find((r) => r.statusCode === 409)!.json().error).toBe('Ainda estou respondendo a mensagem anterior.');
  expect(sessions.get('s1')!.history).toHaveLength(2);
  expect(sessions.get('s1')!.busy).toBe(false);
});

test('503 seguido de nova mensagem → 200 (sessão não trava)', async () => {
  let fail = true;
  const g = fakeProvider('groq', { respond: () => { if (fail) throw new Error('caiu'); return 'voltei'; } });
  const a = await app([g.provider]);
  expect((await a.inject(chat({ sessionId: 's1', text: 'oi' }))).statusCode).toBe(503);
  fail = false;
  const r = await a.inject(chat({ sessionId: 's1', text: 'Oi, ainda está aí?' }));
  expect(r.statusCode).toBe(200);
  expect(r.json().parts).toEqual(['voltei']);
});

test('sessão desconhecida + history → histórico restaurado chega ao provedor', async () => {
  const g = fakeProvider('groq', { respond: 'ok' });
  const a = await app([g.provider]);
  const history = [{ role: 'user', content: 'antes' }, { role: 'assistant', content: 'resposta antiga' }];
  const r = await a.inject(chat({ sessionId: 'nova', text: 'depois', history, mode: 'simulacao' }));
  expect(r.statusCode).toBe(200);
  expect(r.json().mode).toBe('simulacao');
  const msgs = g.responderCalls()[0].messages.slice(1);
  expect(msgs).toEqual([...history, { role: 'user', content: 'depois' }]);
});

test('history enviado é ignorado se a sessão já existe no servidor', async () => {
  const g = fakeProvider('groq', { respond: 'ok' });
  const a = await app([g.provider]);
  await a.inject(chat({ sessionId: 's1', text: 'um' }));
  await a.inject(chat({ sessionId: 's1', text: 'dois', history: [{ role: 'user', content: 'falso' }] }));
  expect(JSON.stringify(g.responderCalls()[1].messages)).not.toContain('falso');
});

test('PUT faults down groq → próxima resposta vem do gemini', async () => {
  const a = await app([fakeProvider('groq', { respond: 'g' }).provider, fakeProvider('gemini', { respond: 'm' }).provider]);
  const put = await a.inject({ method: 'PUT', url: '/api/session/s1/faults', payload: { down: ['groq'], slow: [] } });
  expect(put.statusCode).toBe(200);
  expect(put.json()).toEqual({ faults: { down: ['groq'], slow: [] } });
  const r = await a.inject(chat({ sessionId: 's1', text: 'oi' }));
  expect(r.json().provider).toBe('gemini');
  const get = await a.inject({ method: 'GET', url: '/api/session/s1' });
  expect(get.json()).toEqual({ mode: 'vendedor', faults: { down: ['groq'], slow: [] } });
});

test('PUT faults com provedor inválido → 400', async () => {
  const a = await app([]);
  const r = await a.inject({ method: 'PUT', url: '/api/session/s1/faults', payload: { down: ['foo'], slow: [] } });
  expect(r.statusCode).toBe(400);
});

test('GET /api/providers', async () => {
  const a = await app([]);
  const r = await a.inject({ method: 'GET', url: '/api/providers' });
  expect(r.json()).toEqual([
    { name: 'groq', enabled: true }, { name: 'gemini', enabled: true },
    { name: 'openai', enabled: false }, { name: 'anthropic', enabled: false },
  ]);
});

test('GET /api/logs filtra pela sessão e não tem texto das mensagens', async () => {
  const a = await app([fakeProvider('groq', { respond: 'resposta secreta' }).provider]);
  await a.inject(chat({ sessionId: 's1', text: 'mensagem secreta' }));
  await a.inject(chat({ sessionId: 's2', text: 'outra' }));
  const r = await a.inject({ method: 'GET', url: '/api/logs?sessionId=s1' });
  expect(r.statusCode).toBe(200);
  expect(r.json()).toHaveLength(1);
  expect(r.body).not.toContain('secreta');
  expect((await a.inject({ method: 'GET', url: '/api/logs' })).statusCode).toBe(400);
});

test('X-Forwarded-For falsificado não burla o limite por IP (confia só no último proxy)', async () => {
  const a = await app([fakeProvider('groq', {}).provider]);
  let last = 0;
  for (let i = 0; i < 31; i++) {
    last = (await a.inject({ ...chat({ sessionId: `x${i}`, text: 'oi' }, '10.0.0.1'), headers: { 'x-forwarded-for': `${i}.${i}.${i}.${i}, 8.8.4.4` } })).statusCode;
  }
  expect(last).toBe(429);
});

test('histórico restaurado é limitado em tamanho', async () => {
  const g = fakeProvider('groq', { respond: 'ok' });
  const a = await app([g.provider]);
  const history = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x'.repeat(5000) }));
  expect((await a.inject(chat({ sessionId: 'grande', text: 'oi', history }))).statusCode).toBe(200);
  const msgs = g.responderCalls()[0].messages.slice(1);
  const total = msgs.reduce((n, m) => n + m.content.length, 0);
  expect(total).toBeLessThanOrEqual(16000 + 2);
  for (const m of msgs) expect(m.content.length).toBeLessThanOrEqual(m.role === 'user' ? 1000 : 4000);
  expect(msgs[msgs.length - 1]).toEqual({ role: 'user', content: 'oi' });
});
