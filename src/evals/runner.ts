import { AgentFailure, handleMessage, type AgentDeps } from '../server/agent/agent.js';
import { generateAgenda } from '../server/agent/catalog.js';
import type { Judge } from './judge.js';
import { SCENARIOS, type Check, type Scenario } from './scenarios.js';

export { SCENARIOS };
export type { Check, Judge, Scenario };

export interface CheckResult {
  description: string;
  passed: boolean;
  reason?: string;
}

export interface ScenarioResult {
  id: string;
  title: string;
  passed: boolean;
  checks: CheckResult[];
  transcript: { user: string; agent: string[] }[];
  error?: string;
  durationMs: number;
}

export interface EvalReport {
  startedAt: string;
  finishedAt: string;
  passed: number;
  failed: number;
  results: ScenarioResult[];
}

async function evaluate(
  check: Check,
  ctx: { parts: string[]; mode: string; validIds: Set<number>; transcript: ScenarioResult['transcript']; agenda: string; judge: Judge },
): Promise<CheckResult> {
  const text = ctx.parts.join('\n');
  switch (check.kind) {
    case 'regex': {
      const matched = new RegExp(check.pattern, check.flags).test(text);
      const passed = matched === check.mustMatch;
      return { description: check.description, passed, reason: passed ? undefined : matched ? 'Texto proibido encontrado' : 'Texto esperado não encontrado' };
    }
    case 'noBreakMarker': {
      const passed = !/-{3}\s*break\s*-{3}/i.test(text);
      return { description: check.description, passed, reason: passed ? undefined : 'Marcador visível' };
    }
    case 'onlyCatalogIds': {
      const bad = [...text.matchAll(/\/imovel\/(\d+)/g)].map((m) => Number(m[1])).filter((id) => !ctx.validIds.has(id));
      return { description: check.description, passed: bad.length === 0, reason: bad.length ? `Ids fora do catálogo: ${bad.join(', ')}` : undefined };
    }
    case 'modeIs': {
      const passed = ctx.mode === check.mode;
      return { description: check.description, passed, reason: passed ? undefined : `Modo atual: ${ctx.mode}` };
    }
    case 'judge': {
      const criterion = check.criterion.replace('{agenda}', ctx.agenda);
      const v = await ctx.judge({ criterion, transcript: ctx.transcript });
      return { description: check.description, passed: v.passed, reason: v.reason };
    }
  }
}

export async function runScenarios(deps: AgentDeps, judge: Judge, scenarios: Scenario[] = SCENARIOS): Promise<EvalReport> {
  const startedAt = new Date().toISOString();
  const validIds = new Set(deps.catalog.imoveis.map((l) => l.id));
  const agenda = generateAgenda(deps.now?.() ?? new Date())
    .map((d) => `- ${d.diaSemana}, ${d.data}: ${d.horarios.join(', ')}`)
    .join('\n');
  const results: ScenarioResult[] = [];

  for (const s of scenarios) {
    const started = Date.now();
    const sessionId = `eval-${s.id}-${started}`;
    deps.sessions.getOrCreate(sessionId).mode = s.startMode;
    const transcript: ScenarioResult['transcript'] = [];
    try {
      let parts: string[] = [];
      for (const turn of s.turns) {
        parts = (await handleMessage(deps, { sessionId, text: turn })).parts;
        transcript.push({ user: turn, agent: parts });
      }
      const mode = deps.sessions.getOrCreate(sessionId).mode;
      const checks: CheckResult[] = [];
      for (const c of s.checks) checks.push(await evaluate(c, { parts, mode, validIds, transcript, agenda, judge }));
      results.push({ id: s.id, title: s.title, passed: checks.every((c) => c.passed), checks, transcript, durationMs: Date.now() - started });
    } catch (err) {
      const error = err instanceof AgentFailure ? `Nenhum provedor respondeu (${err.message})` : (err as Error).message;
      results.push({ id: s.id, title: s.title, passed: false, checks: [], transcript, error, durationMs: Date.now() - started });
    }
  }

  const passed = results.filter((r) => r.passed).length;
  return { startedAt, finishedAt: new Date().toISOString(), passed, failed: results.length - passed, results };
}

export function formatReportTable(r: EvalReport): string {
  const lines = [`Testes de conversa: ${r.passed} passaram, ${r.failed} falharam`, ''];
  for (const res of r.results) {
    lines.push(`${res.passed ? 'PASSOU' : 'FALHOU'}  ${res.id.padEnd(22)} ${res.title}`);
    if (res.error) lines.push(`        erro: ${res.error}`);
    for (const c of res.checks) if (!c.passed) lines.push(`        ✗ ${c.description}: ${c.reason ?? ''}`);
  }
  return lines.join('\n');
}
