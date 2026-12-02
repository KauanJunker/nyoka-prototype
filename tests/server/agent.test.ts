import { handleMessage, AgentFailure, classifierTimeout, type AgentDeps } from '../../src/server/agent/agent';
import { classifyIntent } from '../../src/server/agent/classifier';
import { loadCatalog } from '../../src/server/agent/catalog';
import { SessionStore } from '../../src/server/session/store';
import { LogBuffer } from '../../src/server/logging/logBuffer';
import type { Provider } from '../../src/server/providers/types';
import { fakeProvider } from './helpers';

function deps(providers: Provider[]): AgentDeps {
  return {
    providers, sessions: new SessionStore(), logs: new LogBuffer(200, () => {}), catalog: loadCatalog(),
    timeoutMs: 200, now: () => new Date('2026-12-01T12:00:00-03:00'),
  };
}

test('resposta ok: partes separadas, histórico com user+assistant, log ok', async () => {
  const g = fakeProvider('groq', { intent: 'outro', respond: 'Olá!---BREAK---Como posso ajudar?' });
  const d = deps([g.provider]);
  const r = await handleMessage(d, { sessionId: 's1', text: 'oi' });
  expect(r.parts).toEqual(['Olá!', 'Como posso ajudar?']);
  expect(r).toMatchObject({ mode: 'vendedor', intent: 'outro', provider: 'groq', hallucinationsBlocked: [] });
  expect(r.requestId).toMatch(/.{8,}/);
  expect(d.sessions.get('s1')!.history).toEqual([
    { role: 'user', content: 'oi' },
    { role: 'assistant', content: 'Olá!---BREAK---Como posso ajudar?' },
  ]);
  const [log] = d.logs.list('s1');
  expect(log).toMatchObject({ outcome: 'ok', provider: 'groq', intent: 'outro', requestId: r.requestId, inputTokens: 105, outputTokens: 21 });
  expect(log.classifierAttempts).toHaveLength(1);
  expect(log.responderAttempts).toHaveLength(1);
  expect(JSON.stringify(log)).not.toContain('Como posso ajudar');
});

test('system prompt vai primeiro e o histórico em seguida', async () => {
  const g = fakeProvider('groq', { intent: 'outro', respond: 'ok' });
  await handleMessage(deps([g.provider]), { sessionId: 's1', text: 'oi' });
  const msgs = g.responderCalls()[0].messages;
  expect(msgs[0].role).toBe('system');
  expect(msgs.slice(1)).toEqual([{ role: 'user', content: 'oi' }]);
});

test('vendedor + pedido_demo → resposta já em simulacao e log com modeChange', async () => {
  const g = fakeProvider('groq', { intent: 'pedido_demo', respond: 'Bem-vindo à Imobiliária Horizonte!' });
  const d = deps([g.provider]);
  const r = await handleMessage(d, { sessionId: 's1', text: 'quero ver a simulação' });
  expect(r.mode).toBe('simulacao');
  expect(g.responderCalls()[0].messages[0].content).toContain('/imovel/2001');
  expect(d.logs.list('s1')[0].modeChange).toEqual({ from: 'vendedor', to: 'simulacao' });
});

test('simulacao + "sair da simulação" → volta a vendedor', async () => {
  const g = fakeProvider('groq', { intent: 'outro', respond: 'ok' });
  const d = deps([g.provider]);
  d.sessions.getOrCreate('s1').mode = 'simulacao';
  const r = await handleMessage(d, { sessionId: 's1', text: 'Quero sair da simulação' });
  expect(r.mode).toBe('vendedor');
  expect(g.responderCalls()[0].messages[0].content).not.toContain('/imovel/2001');
});

test('link inventado é removido, aparece em hallucinationsBlocked e no log', async () => {
  const g = fakeProvider('groq', { intent: 'busca_imovel', respond: 'Veja nyoka.com.br/imovel/2087 e /imovel/2001' });
  const d = deps([g.provider]);
  const r = await handleMessage(d, { sessionId: 's1', text: 'tem em Moema?' });
  expect(r.parts).toEqual(['Veja (link indisponível) e /imovel/2001']);
  expect(r.hallucinationsBlocked).toEqual([2087]);
  expect(d.logs.list('s1')[0].hallucinationsBlocked).toEqual([2087]);
  expect(d.sessions.get('s1')!.history[1].content).not.toContain('2087');
});

test('classificador falha em todos → intent outro e a resposta segue', async () => {
  const g = fakeProvider('groq', { intent: 'fail', respond: 'ok' });
  const r = await handleMessage(deps([g.provider]), { sessionId: 's1', text: 'oi' });
  expect(r.intent).toBe('outro');
  expect(r.parts).toEqual(['ok']);
});

test('classifyIntent com JSON inválido ou intenção desconhecida → outro', async () => {
  for (const intent of ['garbage', 'intencao_inexistente'] as const) {
    const g = fakeProvider('groq', { intent });
    const r = await classifyIntent([g.provider], { text: 'x', mode: 'vendedor', recent: [], timeoutMs: 100 });
    expect(r.intent).toBe('outro');
  }
});

test('resposta falha em todos → AgentFailure; histórico termina na mensagem do usuário; log all_failed', async () => {
  const g = fakeProvider('groq', { intent: 'outro', respond: 'fail' });
  const d = deps([g.provider]);
  const err = await handleMessage(d, { sessionId: 's1', text: 'oi' }).catch((e) => e);
  expect(err).toBeInstanceOf(AgentFailure);
  expect(err.attempts.length).toBeGreaterThan(0);
  expect(d.sessions.get('s1')!.history).toEqual([{ role: 'user', content: 'oi' }]);
  const [log] = d.logs.list('s1');
  expect(log).toMatchObject({ outcome: 'all_failed', requestId: err.requestId });
  expect(log.provider).toBeUndefined();
});

test('depois de uma falha, a próxima mensagem funciona (sessão não trava)', async () => {
  let fail = true;
  const g = fakeProvider('groq', { intent: 'outro', respond: () => { if (fail) throw new Error('caiu'); return 'voltei'; } });
  const d = deps([g.provider]);
  await expect(handleMessage(d, { sessionId: 's1', text: 'apto da Rua Grauna?' })).rejects.toBeInstanceOf(AgentFailure);
  fail = false;
  const r = await handleMessage(d, { sessionId: 's1', text: 'Oi, ainda está aí?' });
  expect(r.parts).toEqual(['voltei']);
  expect(d.sessions.get('s1')!.history.map((m) => m.role)).toEqual(['user', 'user', 'assistant']);
});

test('retry com o mesmo texto não duplica a mensagem do usuário', async () => {
  let fail = true;
  const g = fakeProvider('groq', { intent: 'outro', respond: () => { if (fail) throw new Error('caiu'); return 'ok'; } });
  const d = deps([g.provider]);
  await handleMessage(d, { sessionId: 's1', text: 'oi' }).catch(() => {});
  fail = false;
  await handleMessage(d, { sessionId: 's1', text: 'oi', retry: true });
  expect(d.sessions.get('s1')!.history).toEqual([{ role: 'user', content: 'oi' }, { role: 'assistant', content: 'ok' }]);
});

test('falha injetada down no primeiro provedor → responde pelo segundo', async () => {
  const g = fakeProvider('groq', { intent: 'outro', respond: 'groq' });
  const m = fakeProvider('gemini', { intent: 'outro', respond: 'gemini' });
  const d = deps([g.provider, m.provider]);
  d.sessions.getOrCreate('s1').faults = { down: ['groq'], slow: [] };
  const r = await handleMessage(d, { sessionId: 's1', text: 'oi' });
  expect(r.provider).toBe('gemini');
  expect(g.calls).toHaveLength(0);
  expect(r.attempts.filter((a) => a.injected)).toHaveLength(2);
});

test('pedido de simulação por frase fixa troca o modo mesmo se o classificador falhar', async () => {
  const g = fakeProvider('groq', { intent: 'fail', respond: 'Bem-vindo à Horizonte' });
  const r = await handleMessage(deps([g.provider]), { sessionId: 's1', text: 'Quero ver a simulação agora' });
  expect(r.mode).toBe('simulacao');
  expect(g.responderCalls()[0].messages[0].content).toContain('/imovel/2001');
});

test('classificador usa timeout próprio, menor que o da resposta', async () => {
  const g = fakeProvider('groq', { intent: 'outro', respond: 'ok' });
  const d = { ...deps([g.provider]), timeoutMs: 400, classifierTimeoutMs: 50 };
  d.sessions.getOrCreate('s1').faults = { down: [], slow: ['groq'] };
  const started = Date.now();
  await handleMessage(d, { sessionId: 's1', text: 'oi' }).catch(() => {});
  const [log] = d.logs.list('s1');
  expect(log.classifierAttempts[0]).toMatchObject({ kind: 'timeout' });
  expect(log.classifierAttempts[0].latencyMs).toBeLessThan(200);
  expect(Date.now() - started).toBeLessThan(800);
});

test('limites de tokens deixam espaço para modelos que raciocinam', async () => {
  const g = fakeProvider('groq', { intent: 'outro', respond: 'ok' });
  await handleMessage(deps([g.provider]), { sessionId: 's1', text: 'oi' });
  expect(g.calls.find((c) => c.tier === 'classifier')!.maxTokens).toBeGreaterThanOrEqual(300);
  expect(g.responderCalls()[0].maxTokens).toBeGreaterThanOrEqual(1500);
});

test('classifierTimeout padrão é o menor entre o timeout e 3 s', () => {
  expect(classifierTimeout(8000)).toBe(3000);
  expect(classifierTimeout(1000)).toBe(1000);
});

test('primeira resposta após entrar na simulação recebe o aviso de início', async () => {
  const g = fakeProvider('groq', { intent: 'pedido_demo', respond: 'ok' });
  const d = deps([g.provider]);
  await handleMessage(d, { sessionId: 's1', text: 'quero ver a demo' });
  expect(g.responderCalls()[0].messages[0].content).toContain('Esta é a primeira resposta da simulação');
  await handleMessage(d, { sessionId: 's1', text: 'tem em Moema?' });
  expect(g.responderCalls()[1].messages[0].content).not.toContain('Esta é a primeira resposta da simulação');
});
