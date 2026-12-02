import type { ProviderName } from '../config.js';
import {
  ProviderError,
  type CompletionRequest,
  type CompletionResult,
  type Provider,
  type ProviderErrorKind,
} from '../providers/types.js';

export interface Attempt {
  provider: ProviderName;
  ok: boolean;
  latencyMs: number;
  retry: boolean;
  error?: string;
  kind?: ProviderErrorKind;
  status?: number;
  model?: string;
  injected?: boolean;
}

export interface FallbackResult {
  result: CompletionResult;
  provider: ProviderName;
  attempts: Attempt[];
}

export class AllProvidersFailedError extends Error {
  constructor(
    readonly attempts: Attempt[],
    message = 'Todos os provedores de IA falharam',
  ) {
    super(message);
    this.name = 'AllProvidersFailedError';
  }
}

async function attemptOnce(
  provider: Provider,
  req: Omit<CompletionRequest, 'signal'>,
  timeoutMs: number,
): Promise<CompletionResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Corrida com o timeout: mesmo um provedor que ignore o signal não segura a conversa.
    // O rejeite do timeout espera um ciclo para o erro do próprio provedor (mais informativo) vencer.
    return await Promise.race([
      provider.complete({ ...req, signal: controller.signal }),
      new Promise<never>((_, reject) =>
        controller.signal.addEventListener('abort', () =>
          setTimeout(() => reject(new ProviderError('Tempo esgotado', provider.name, 'timeout')), 5),
        ),
      ),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Tenta cada provedor em ordem; repete uma vez no mesmo provedor só para erros transitórios. */
export async function completeWithFallback(
  providers: Provider[],
  req: Omit<CompletionRequest, 'signal'>,
  opts: { timeoutMs: number; maxRetriesPerProvider?: number },
): Promise<FallbackResult> {
  if (providers.length === 0) throw new AllProvidersFailedError([], 'Nenhum provedor de IA configurado');
  const maxRetries = opts.maxRetriesPerProvider ?? 1;
  const attempts: Attempt[] = [];

  for (const provider of providers) {
    for (let i = 0; i <= maxRetries; i++) {
      const started = performance.now();
      try {
        const result = await attemptOnce(provider, req, opts.timeoutMs);
        attempts.push({ provider: provider.name, ok: true, latencyMs: Math.round(performance.now() - started), retry: i > 0, model: result.model });
        return { result, provider: provider.name, attempts };
      } catch (err) {
        const pe = err instanceof ProviderError ? err : undefined;
        attempts.push({
          provider: provider.name,
          ok: false,
          latencyMs: Math.round(performance.now() - started),
          retry: i > 0,
          error: (err as Error).message,
          kind: pe?.kind,
          status: pe?.status,
          injected: pe?.injected || undefined,
        });
        if (!pe?.transient) break;
      }
    }
  }
  throw new AllProvidersFailedError(attempts);
}
