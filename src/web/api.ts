export type ProviderName = 'groq' | 'gemini' | 'openai' | 'anthropic';
export type AgentMode = 'vendedor' | 'simulacao';
export interface ChatMessage { role: 'user' | 'assistant'; content: string }
export interface SessionFaults { down: ProviderName[]; slow: ProviderName[] }
export interface Attempt {
  provider: ProviderName; ok: boolean; latencyMs: number; retry: boolean;
  error?: string; kind?: string; status?: number; model?: string; injected?: boolean;
}
export interface AgentReply {
  requestId: string; parts: string[]; mode: AgentMode; intent: string; provider: ProviderName;
  attempts: Attempt[]; latencyMs: number; hallucinationsBlocked: number[];
}
export interface LogEntry {
  ts: string; requestId: string; sessionId: string; mode: AgentMode; intent: string; outcome: 'ok' | 'all_failed';
  provider?: ProviderName; classifierAttempts: Attempt[]; responderAttempts: Attempt[]; latencyMs: number;
  inputTokens: number; outputTokens: number; costUsd: number; hallucinationsBlocked: number[];
  modeChange?: { from: AgentMode; to: AgentMode };
}
export interface SqlDemoResult { query: string; params?: unknown[]; rows: Record<string, unknown>[]; error?: string }
export interface CheckResult { description: string; passed: boolean; reason?: string }
export interface ScenarioResult {
  id: string; title: string; passed: boolean; checks: CheckResult[];
  transcript: { user: string; agent: string[] }[]; error?: string; durationMs: number;
}
export interface EvalReport { startedAt: string; finishedAt: string; passed: number; failed: number; results: ScenarioResult[] }

export type ApiError = { ok: false; status: number; error: string; requestId?: string; attempts?: Attempt[]; retryAfterSec?: number };
export type ApiResult<T> = { ok: true; data: T } | ApiError;

async function request<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { ...(init?.body ? { 'content-type': 'application/json' } : {}), ...(init?.headers ?? {}) },
    });
  } catch {
    return { ok: false, status: 0, error: 'Sem conexão com o servidor. Verifique a internet e tente de novo.' };
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, status: res.status, error: body.error ?? `Erro ${res.status}`, ...body };
  return { ok: true, data: body as T };
}

export function sendMessage(body: { sessionId: string; text: string; retry?: boolean; history?: ChatMessage[]; mode?: AgentMode }) {
  return request<AgentReply>('/api/chat', { method: 'POST', body: JSON.stringify(body) });
}
export const getProviders = () => request<{ name: ProviderName; enabled: boolean }[]>('/api/providers');
export const getSession = (id: string) => request<{ mode: AgentMode; faults: SessionFaults }>(`/api/session/${encodeURIComponent(id)}`);
export const putFaults = (id: string, faults: SessionFaults) =>
  request<{ faults: SessionFaults }>(`/api/session/${encodeURIComponent(id)}/faults`, { method: 'PUT', body: JSON.stringify(faults) });
export const getLogs = (id: string) => request<LogEntry[]>(`/api/logs?sessionId=${encodeURIComponent(id)}`);
export const runSecurity = (kind: 'vulnerable' | 'safe', bairro: string) =>
  request<SqlDemoResult>(`/api/security/${kind}?bairro=${encodeURIComponent(bairro)}`);
export const getSecurityExamples = () => request<{ label: string; value: string }[]>('/api/security/examples');
export const runEvals = (token: string) => request<{ running: boolean }>('/api/evals/run', { method: 'POST', headers: { 'x-admin-token': token } });
export const getLatestEvals = () => request<{ running: boolean; report: EvalReport }>('/api/evals/latest');
