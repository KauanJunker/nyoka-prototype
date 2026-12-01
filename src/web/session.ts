import type { AgentMode, ChatMessage } from './api';

const ID_KEY = 'nyoka.sessionId';
const HISTORY_KEY = 'nyoka.history';
let memoryId: string | undefined;

function defaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    /* contexto sem crypto.randomUUID */
  }
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Id da sessão salvo no navegador; se o storage estiver bloqueado, fica só em memória. */
export function getSessionId(storage: Storage | null = defaultStorage()): string {
  try {
    const saved = storage?.getItem(ID_KEY);
    if (saved && /^[A-Za-z0-9-]{8,64}$/.test(saved)) return saved;
  } catch {
    /* storage indisponível */
  }
  memoryId ??= newId();
  try {
    storage?.setItem(ID_KEY, memoryId);
  } catch {
    /* segue em memória */
  }
  return memoryId;
}

export function loadHistory(storage: Storage | null = defaultStorage()): { history: ChatMessage[]; mode: AgentMode } {
  try {
    const raw = storage?.getItem(HISTORY_KEY);
    if (raw) {
      const v = JSON.parse(raw) as { history?: unknown; mode?: unknown };
      if (Array.isArray(v.history)) {
        return { history: v.history as ChatMessage[], mode: v.mode === 'simulacao' ? 'simulacao' : 'vendedor' };
      }
    }
  } catch {
    /* storage indisponível ou JSON inválido */
  }
  return { history: [], mode: 'vendedor' };
}

export function saveHistory(value: { history: ChatMessage[]; mode: AgentMode }, storage: Storage | null = defaultStorage()): void {
  try {
    storage?.setItem(HISTORY_KEY, JSON.stringify({ history: value.history.slice(-40), mode: value.mode }));
  } catch {
    /* sem persistência, tudo bem */
  }
}

export function clearHistory(storage: Storage | null = defaultStorage()): void {
  try {
    storage?.removeItem(HISTORY_KEY);
    storage?.removeItem(ID_KEY);
  } catch {
    /* nada a limpar */
  }
  memoryId = undefined;
}
