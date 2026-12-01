import type { ModelPair, ProviderName } from '../config.js';

export type { ModelPair, ProviderName };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type ModelTier = 'classifier' | 'responder';

export interface CompletionRequest {
  messages: ChatMessage[];
  tier: ModelTier;
  maxTokens?: number;
  temperature?: number;
  json?: boolean;
  signal?: AbortSignal;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface CompletionResult {
  text: string;
  model: string;
  usage: Usage;
}

export interface Provider {
  name: ProviderName;
  complete(req: CompletionRequest): Promise<CompletionResult>;
}

export type ProviderErrorKind = 'http' | 'timeout' | 'network' | 'empty' | 'injected';

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly provider: ProviderName,
    readonly kind: ProviderErrorKind,
    readonly status?: number,
    /** true quando a falha foi simulada pelo painel de falhas. */
    readonly injected = false,
  ) {
    super(message);
    this.name = 'ProviderError';
  }

  get transient(): boolean {
    if (this.kind === 'network') return true;
    return this.status !== undefined && (this.status === 429 || this.status >= 500);
  }
}

export function isAbortError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { name?: string }).name === 'AbortError';
}

/** Executa o fetch e traduz falhas de rede, timeout e HTTP em ProviderError. */
export async function postJson(
  provider: ProviderName,
  fetchImpl: typeof fetch,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (isAbortError(err)) throw new ProviderError('Tempo esgotado', provider, 'timeout');
    throw new ProviderError(`Falha de rede: ${(err as Error).message}`, provider, 'network');
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new ProviderError(`HTTP ${res.status}: ${text.slice(0, 200)}`, provider, 'http', res.status);
  }
  try {
    return await res.json();
  } catch (err) {
    if (isAbortError(err)) throw new ProviderError('Tempo esgotado', provider, 'timeout');
    throw new ProviderError('Resposta não é JSON', provider, 'http', res.status);
  }
}

export function requireText(provider: ProviderName, text: unknown): string {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new ProviderError('Resposta vazia do provedor', provider, 'empty');
  }
  return text;
}
