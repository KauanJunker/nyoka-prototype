import type { ProviderName } from '../config.js';
import { ProviderError, type Provider } from '../providers/types.js';

export interface SessionFaults {
  down: ProviderName[];
  slow: ProviderName[];
}

export const NO_FAULTS: SessionFaults = Object.freeze({ down: [], slow: [] }) as SessionFaults;

function waitUnlessAborted(ms: number, provider: ProviderName, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new ProviderError('Tempo esgotado (lentidão simulada)', provider, 'timeout', undefined, true));
    };
    if (signal?.aborted) return abort();
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

/** Envolve um provedor real com as falhas que a sessão ligou no painel. */
export function withFaults(p: Provider, faults: SessionFaults, slowDelayMs = 10_000): Provider {
  const down = faults.down.includes(p.name);
  const slow = faults.slow.includes(p.name);
  if (!down && !slow) return p;
  return {
    name: p.name,
    async complete(req) {
      if (down) throw new ProviderError('Provedor fora do ar (simulado)', p.name, 'injected', 503, true);
      await waitUnlessAborted(slowDelayMs, p.name, req.signal);
      return p.complete(req);
    },
  };
}
