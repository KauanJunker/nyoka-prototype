import { ProviderError, type CompletionRequest, type Provider, type ProviderName } from '../../src/server/providers/types';
import { AllProvidersFailedError, completeWithFallback } from '../../src/server/resilience/fallback';
import { NO_FAULTS, withFaults } from '../../src/server/resilience/faults';

type Step = 'ok' | number | 'hang' | 'network';

function scripted(name: ProviderName, steps: Step[]) {
  const calls: CompletionRequest[] = [];
  const p: Provider = {
    name,
    async complete(req) {
      calls.push(req);
      const step = steps[Math.min(calls.length - 1, steps.length - 1)];
      if (step === 'ok') return { text: `resposta ${name}`, model: `${name}-m`, usage: { inputTokens: 1, outputTokens: 1 } };
      if (step === 'network') throw new ProviderError('rede', name, 'network');
      if (step === 'hang') {
        return new Promise((_, reject) => {
          req.signal?.addEventListener('abort', () => reject(new ProviderError('Tempo esgotado', name, 'timeout')));
        });
      }
      throw new ProviderError(`HTTP ${step}`, name, 'http', step);
    },
  };
  return { p, calls };
}

const req = { tier: 'responder' as const, messages: [{ role: 'user' as const, content: 'oi' }] };
const opts = { timeoutMs: 50 };

test('primeiro provedor ok → 1 tentativa', async () => {
  const g = scripted('groq', ['ok']);
  const r = await completeWithFallback([g.p], req, opts);
  expect(r.provider).toBe('groq');
  expect(r.result.text).toBe('resposta groq');
  expect(r.attempts).toHaveLength(1);
  expect(r.attempts[0]).toMatchObject({ provider: 'groq', ok: true, retry: false, model: 'groq-m' });
  expect(g.calls[0].signal).toBeInstanceOf(AbortSignal);
});

test('primeiro 503 duas vezes → tenta de novo uma vez e passa ao segundo', async () => {
  const g = scripted('groq', [503, 503]);
  const m = scripted('gemini', ['ok']);
  const r = await completeWithFallback([g.p, m.p], req, opts);
  expect(r.provider).toBe('gemini');
  expect(r.attempts.map((a) => [a.provider, a.ok, a.retry, a.status])).toEqual([
    ['groq', false, false, 503], ['groq', false, true, 503], ['gemini', true, false, undefined],
  ]);
});

test('retry com sucesso no mesmo provedor', async () => {
  const g = scripted('groq', [429, 'ok']);
  const r = await completeWithFallback([g.p], req, opts);
  expect(r.provider).toBe('groq');
  expect(r.attempts.map((a) => a.ok)).toEqual([false, true]);
});

test('erro 400 não repete no mesmo provedor', async () => {
  const g = scripted('groq', [400]);
  const m = scripted('gemini', ['ok']);
  const r = await completeWithFallback([g.p, m.p], req, opts);
  expect(g.calls).toHaveLength(1);
  expect(r.attempts).toHaveLength(2);
});

test('timeout conta como falha, não repete, passa ao próximo', async () => {
  const g = scripted('groq', ['hang']);
  const m = scripted('gemini', ['ok']);
  const r = await completeWithFallback([g.p, m.p], req, opts);
  expect(g.calls).toHaveLength(1);
  expect(r.attempts[0]).toMatchObject({ provider: 'groq', ok: false, kind: 'timeout' });
  expect(r.attempts[0].latencyMs).toBeGreaterThanOrEqual(40);
  expect(r.provider).toBe('gemini');
});

test('erro desconhecido (não ProviderError) conta como falha e passa ao próximo', async () => {
  const bad: Provider = { name: 'groq', complete: async () => { throw new Error('boom'); } };
  const m = scripted('gemini', ['ok']);
  const r = await completeWithFallback([bad, m.p], req, opts);
  expect(r.attempts[0]).toMatchObject({ ok: false, error: 'boom' });
});

test('todos falham → AllProvidersFailedError com todas as tentativas', async () => {
  const g = scripted('groq', ['network']);
  const m = scripted('gemini', [400]);
  const err = await completeWithFallback([g.p, m.p], req, opts).catch((e) => e);
  expect(err).toBeInstanceOf(AllProvidersFailedError);
  expect(err.attempts).toHaveLength(3);
});

test('lista vazia → AllProvidersFailedError com mensagem "Nenhum provedor de IA configurado"', async () => {
  const err = await completeWithFallback([], req, opts).catch((e) => e);
  expect(err).toBeInstanceOf(AllProvidersFailedError);
  expect(err.message).toBe('Nenhum provedor de IA configurado');
  expect(err.attempts).toEqual([]);
});

test('withFaults down: não chama o provedor real e marca injected', async () => {
  const g = scripted('groq', ['ok']);
  const m = scripted('gemini', ['ok']);
  const faults = { down: ['groq' as const], slow: [] };
  const r = await completeWithFallback([withFaults(g.p, faults), withFaults(m.p, faults)], req, opts);
  expect(g.calls).toHaveLength(0);
  expect(r.provider).toBe('gemini');
  expect(r.attempts[0]).toMatchObject({ provider: 'groq', ok: false, injected: true, kind: 'injected', status: 503 });
  expect(r.attempts[1]).toMatchObject({ provider: 'groq', retry: true, injected: true });
});

test('withFaults slow + timeout menor que o atraso: provedor real nunca é chamado', async () => {
  const g = scripted('groq', ['ok']);
  const m = scripted('gemini', ['ok']);
  const faults = { down: [], slow: ['groq' as const] };
  const r = await completeWithFallback([withFaults(g.p, faults, 200), m.p], req, opts);
  await new Promise((res) => setTimeout(res, 250));
  expect(g.calls).toHaveLength(0);
  expect(r.attempts[0]).toMatchObject({ provider: 'groq', ok: false, kind: 'timeout', injected: true });
});

test('withFaults slow com atraso menor que o timeout: responde depois do atraso', async () => {
  const g = scripted('groq', ['ok']);
  const r = await completeWithFallback([withFaults(g.p, { down: [], slow: ['groq'] }, 20)], req, { timeoutMs: 500 });
  expect(r.provider).toBe('groq');
  expect(r.attempts[0].latencyMs).toBeGreaterThanOrEqual(15);
});

test('withFaults sem falhas para o provedor: delega direto', async () => {
  const g = scripted('groq', ['ok']);
  expect(withFaults(g.p, NO_FAULTS)).toBe(g.p);
});
