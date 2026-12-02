import { randomUUID } from 'node:crypto';
import type { ProviderName } from '../config.js';
import type { LogBuffer } from '../logging/logBuffer.js';
import { estimateCostUsd } from '../providers/pricing.js';
import type { Provider } from '../providers/types.js';
import { AllProvidersFailedError, completeWithFallback, type Attempt } from '../resilience/fallback.js';
import { withFaults } from '../resilience/faults.js';
import type { SessionStore } from '../session/store.js';
import { generateAgenda, type Catalog } from './catalog.js';
import { classifyIntent } from './classifier.js';
import { splitBreaks, stripUnknownListingLinks } from './postprocess.js';
import { buildSystemPrompt } from './prompts.js';
import type { AgentMode, Intent } from './types.js';

export interface AgentDeps {
  providers: Provider[];
  sessions: SessionStore;
  logs: LogBuffer;
  catalog: Catalog;
  timeoutMs: number;
  /** Timeout do classificador (padrão: classifierTimeout(timeoutMs)). */
  classifierTimeoutMs?: number;
  now?: () => Date;
}

export interface AgentReply {
  requestId: string;
  parts: string[];
  mode: AgentMode;
  intent: Intent;
  provider: ProviderName;
  attempts: Attempt[];
  latencyMs: number;
  hallucinationsBlocked: number[];
}

export class AgentFailure extends Error {
  constructor(
    readonly requestId: string,
    readonly attempts: Attempt[],
    message: string,
  ) {
    super(message);
    this.name = 'AgentFailure';
  }
}

const START_SIMULATION_RE = /\b(ver|iniciar|come[cç]ar|mostr[ae]r?|quero)\b.{0,25}\b(simula[cç][aã]o|demo|demonstra[cç][aã]o)\b/i;
const EXIT_SIMULATION_RE = /sair da simula[cç][aã]o|encerrar (a )?simula[cç][aã]o/i;

function nextMode(mode: AgentMode, intent: Intent, text: string): AgentMode {
  if (mode === 'vendedor' && (intent === 'pedido_demo' || START_SIMULATION_RE.test(text))) return 'simulacao';
  if (mode === 'simulacao' && EXIT_SIMULATION_RE.test(text)) return 'vendedor';
  return mode;
}

/** O classificador é barato e rápido: não deve gastar o timeout inteiro de um provedor lento. */
export function classifierTimeout(timeoutMs: number): number {
  return Math.min(timeoutMs, 3000);
}

export async function handleMessage(
  deps: AgentDeps,
  input: { sessionId: string; text: string; retry?: boolean },
): Promise<AgentReply> {
  const started = performance.now();
  const requestId = randomUUID();
  const session = deps.sessions.getOrCreate(input.sessionId);

  const last = session.history[session.history.length - 1];
  const isRetry = input.retry && last?.role === 'user' && last.content === input.text;
  const recent = isRetry ? session.history.slice(0, -1) : [...session.history];
  if (!isRetry) deps.sessions.append(session.id, { role: 'user', content: input.text });

  const providers = deps.providers.map((p) => withFaults(p, session.faults));

  const classification = await classifyIntent(providers, {
    text: input.text, mode: session.mode, recent, timeoutMs: deps.classifierTimeoutMs ?? classifierTimeout(deps.timeoutMs),
  });
  const intent = classification.intent;

  const fromMode = session.mode;
  session.mode = nextMode(session.mode, intent, input.text);
  const modeChange = fromMode !== session.mode ? { from: fromMode, to: session.mode } : undefined;

  const now = deps.now?.() ?? new Date();
  const system = buildSystemPrompt({
    mode: session.mode,
    intent,
    catalog: deps.catalog,
    agenda: generateAgenda(now),
    simulationJustStarted: modeChange?.to === 'simulacao',
  });

  let tokensIn = classification.usage?.inputTokens ?? 0;
  let tokensOut = classification.usage?.outputTokens ?? 0;
  let cost = classification.usage ? estimateCostUsd(classification.usage.model, classification.usage) : 0;
  const baseLog = {
    ts: now.toISOString(), requestId, sessionId: session.id, mode: session.mode, intent,
    classifierAttempts: classification.attempts, modeChange,
  };

  try {
    const r = await completeWithFallback(
      providers,
      { tier: 'responder', temperature: 0.4, maxTokens: 1500, messages: [{ role: 'system', content: system }, ...session.history] },
      { timeoutMs: deps.timeoutMs },
    );
    tokensIn += r.result.usage.inputTokens;
    tokensOut += r.result.usage.outputTokens;
    cost += estimateCostUsd(r.result.model, r.result.usage);

    const validIds = new Set(deps.catalog.imoveis.map((l) => l.id));
    const cleaned = stripUnknownListingLinks(r.result.text, validIds);
    deps.sessions.append(session.id, { role: 'assistant', content: cleaned.text });
    const latencyMs = Math.round(performance.now() - started);

    deps.logs.add({
      ...baseLog, outcome: 'ok', provider: r.provider, responderAttempts: r.attempts, latencyMs,
      inputTokens: tokensIn, outputTokens: tokensOut, costUsd: cost, hallucinationsBlocked: cleaned.removedIds,
    });

    return {
      requestId, parts: splitBreaks(cleaned.text), mode: session.mode, intent, provider: r.provider,
      attempts: r.attempts, latencyMs, hallucinationsBlocked: cleaned.removedIds,
    };
  } catch (err) {
    const attempts = err instanceof AllProvidersFailedError ? err.attempts : [];
    deps.logs.add({
      ...baseLog, outcome: 'all_failed', responderAttempts: attempts, latencyMs: Math.round(performance.now() - started),
      inputTokens: tokensIn, outputTokens: tokensOut, costUsd: cost, hallucinationsBlocked: [],
    });
    throw new AgentFailure(requestId, attempts, (err as Error).message);
  }
}
