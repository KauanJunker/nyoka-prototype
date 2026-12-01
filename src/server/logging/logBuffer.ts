import type { ProviderName } from '../config.js';
import type { AgentMode, Intent } from '../agent/types.js';
import type { Attempt } from '../resilience/fallback.js';

export type { Intent };

export interface LogEntry {
  ts: string;
  requestId: string;
  sessionId: string;
  mode: AgentMode;
  intent: Intent;
  outcome: 'ok' | 'all_failed';
  provider?: ProviderName;
  classifierAttempts: Attempt[];
  responderAttempts: Attempt[];
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  hallucinationsBlocked: number[];
  modeChange?: { from: AgentMode; to: AgentMode };
}

/** Log estruturado: uma linha JSON por mensagem no stdout e as últimas N entradas em memória. */
export class LogBuffer {
  private entries: LogEntry[] = [];

  constructor(
    private capacity = 200,
    private sink: (line: string) => void = (line) => console.log(line),
  ) {}

  add(e: LogEntry): void {
    this.entries.push(e);
    if (this.entries.length > this.capacity) this.entries.splice(0, this.entries.length - this.capacity);
    this.sink(JSON.stringify(e));
  }

  list(sessionId: string): LogEntry[] {
    return this.entries.filter((e) => e.sessionId === sessionId).reverse();
  }
}
