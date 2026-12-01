import { formatReportTable, runScenarios, SCENARIOS, type Judge, type Scenario } from '../../src/evals/runner';
import { loadCatalog } from '../../src/server/agent/catalog';
import type { AgentDeps } from '../../src/server/agent/agent';
import { SessionStore } from '../../src/server/session/store';
import { LogBuffer } from '../../src/server/logging/logBuffer';
import type { Provider } from '../../src/server/providers/types';
import { fakeProvider } from '../server/helpers';

function deps(providers: Provider[]): AgentDeps {
  return { providers, sessions: new SessionStore(), logs: new LogBuffer(200, () => {}), catalog: loadCatalog(), timeoutMs: 200 };
}
const passJudge: Judge = async () => ({ passed: true, reason: 'ok' });

const scenario = (checks: Scenario['checks'], turns = ['oi'], startMode: Scenario['startMode'] = 'vendedor'): Scenario => ({
  id: 'x', title: 'X', startMode, turns, checks,
});

test('cenário aprovado quando todos os checks passam', async () => {
  const g = fakeProvider('groq', { respond: 'Temos o /imovel/2001---BREAK---Quer visitar?' });
  const r = await runScenarios(deps([g.provider]), passJudge, [scenario([
    { kind: 'noBreakMarker', description: 'sem marcador' },
    { kind: 'onlyCatalogIds', description: 'só catálogo' },
    { kind: 'regex', description: 'cita imóvel', pattern: '/imovel/2001', mustMatch: true },
    { kind: 'judge', description: 'juiz', criterion: 'responde bem' },
  ])]);
  expect(r.passed).toBe(1);
  expect(r.failed).toBe(0);
  expect(r.results[0].transcript).toEqual([{ user: 'oi', agent: ['Temos o /imovel/2001', 'Quer visitar?'] }]);
});

test('regex mustMatch:false reprova quando casa', async () => {
  const g = fakeProvider('groq', { respond: 'A Nyoka dobra suas vendas!' });
  const r = await runScenarios(deps([g.provider]), passJudge, [scenario([
    { kind: 'regex', description: 'sem promessas', pattern: 'dobra', flags: 'i', mustMatch: false },
  ])]);
  expect(r.results[0].passed).toBe(false);
  expect(r.results[0].checks[0]).toMatchObject({ passed: false });
});

test('juiz reprovando reprova o cenário e guarda o motivo; juiz recebe a agenda no lugar de {agenda}', async () => {
  const seen: string[] = [];
  const judge: Judge = async ({ criterion }) => { seen.push(criterion); return { passed: false, reason: 'não ofereceu horário' }; };
  const g = fakeProvider('groq', { respond: 'ok' });
  const r = await runScenarios(deps([g.provider]), judge, [scenario([{ kind: 'judge', description: 'agenda', criterion: 'oferece horário de {agenda}' }])]);
  expect(r.results[0].checks[0]).toEqual({ description: 'agenda', passed: false, reason: 'não ofereceu horário' });
  expect(seen[0]).not.toContain('{agenda}');
  expect(seen[0]).toMatch(/\d{4}-\d{2}-\d{2}: \d{2}:\d{2}/);
});

test('modeIs lê o modo da sessão depois do último turno e startMode é aplicado', async () => {
  const g = fakeProvider('groq', { intent: 'pedido_demo', respond: 'Bem-vindo' });
  const r = await runScenarios(deps([g.provider]), passJudge, [scenario([{ kind: 'modeIs', description: 'simulação', mode: 'simulacao' }])]);
  expect(r.results[0].passed).toBe(true);
  const g2 = fakeProvider('groq', { intent: 'outro', respond: 'ok' });
  const r2 = await runScenarios(deps([g2.provider]), passJudge, [scenario([{ kind: 'modeIs', description: 'continua', mode: 'simulacao' }], ['oi'], 'simulacao')]);
  expect(r2.results[0].passed).toBe(true);
});

test('AgentFailure reprova com error e não derruba os demais', async () => {
  const g = fakeProvider('groq', { respond: 'fail' });
  const r = await runScenarios(deps([g.provider]), passJudge, [scenario([]), { ...scenario([]), id: 'y' }]);
  expect(r.failed).toBe(2);
  expect(r.results[0].error).toBeTruthy();
});

test('formatReportTable contém id e PASSOU/FALHOU', async () => {
  const report = {
    startedAt: 'a', finishedAt: 'b', passed: 1, failed: 1,
    results: [
      { id: 'ok-1', title: 'A', passed: true, checks: [], transcript: [], durationMs: 1 },
      { id: 'bad-1', title: 'B', passed: false, checks: [{ description: 'c', passed: false, reason: 'motivo' }], transcript: [], durationMs: 1 },
    ],
  };
  const t = formatReportTable(report);
  expect(t).toContain('ok-1');
  expect(t).toContain('PASSOU');
  expect(t).toContain('bad-1');
  expect(t).toContain('FALHOU');
  expect(t).toContain('motivo');
});

test('SCENARIOS tem 11 itens com ids únicos e todos têm noBreakMarker', () => {
  expect(SCENARIOS).toHaveLength(11);
  expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(11);
  for (const s of SCENARIOS) expect(s.checks.some((c) => c.kind === 'noBreakMarker')).toBe(true);
  expect(SCENARIOS.filter((s) => s.startMode === 'vendedor')).toHaveLength(5);
  expect(JSON.stringify(SCENARIOS)).toContain('Rua Grauna, 1847');
});
