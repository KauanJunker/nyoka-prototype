import { isAgentMode, type AgentMode } from '../agent/types.js';
import type { ChatMessage } from '../providers/types.js';
import type { SessionFaults } from '../resilience/faults.js';

export type { AgentMode };

export interface Session {
  id: string;
  mode: AgentMode;
  history: ChatMessage[];
  faults: SessionFaults;
  busy: boolean;
  updatedAt: number;
}

export class SessionStore {
  private sessions = new Map<string, Session>();
  private maxMessages: number;
  private ttlMs: number;
  private now: () => number;

  constructor(opts: { maxMessages?: number; ttlMs?: number; now?: () => number } = {}) {
    this.maxMessages = opts.maxMessages ?? 40;
    this.ttlMs = opts.ttlMs ?? 2 * 60 * 60 * 1000;
    this.now = opts.now ?? Date.now;
  }

  get(id: string): Session | undefined {
    const s = this.sessions.get(id);
    if (!s) return undefined;
    if (this.now() - s.updatedAt > this.ttlMs) {
      this.sessions.delete(id);
      return undefined;
    }
    return s;
  }

  getOrCreate(id: string): Session {
    const existing = this.get(id);
    if (existing) {
      existing.updatedAt = this.now();
      return existing;
    }
    this.pruneExpired();
    const s: Session = { id, mode: 'vendedor', history: [], faults: { down: [], slow: [] }, busy: false, updatedAt: this.now() };
    this.sessions.set(id, s);
    return s;
  }

  restore(id: string, history: ChatMessage[], mode: AgentMode): Session {
    const s = this.getOrCreate(id);
    s.history = (Array.isArray(history) ? history : [])
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({ role: m.role, content: m.content }))
      .slice(-this.maxMessages);
    s.mode = isAgentMode(mode) ? mode : 'vendedor';
    return s;
  }

  append(id: string, msg: ChatMessage): void {
    const s = this.getOrCreate(id);
    s.history.push(msg);
    if (s.history.length > this.maxMessages) s.history = s.history.slice(-this.maxMessages);
  }

  private pruneExpired(): void {
    const now = this.now();
    for (const [id, s] of this.sessions) if (now - s.updatedAt > this.ttlMs) this.sessions.delete(id);
  }
}
