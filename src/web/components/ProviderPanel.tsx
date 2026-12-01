import { useEffect, useState } from 'react';
import { getProviders, getSession, putFaults, type ProviderName, type SessionFaults } from '../api';

const LABELS: Record<ProviderName, string> = { groq: 'Groq', gemini: 'Gemini', openai: 'OpenAI', anthropic: 'Anthropic' };

export function ProviderPanel({ sessionId }: { sessionId: string }) {
  const [providers, setProviders] = useState<{ name: ProviderName; enabled: boolean }[]>([]);
  const [faults, setFaults] = useState<SessionFaults>({ down: [], slow: [] });
  const [error, setError] = useState<string>();

  useEffect(() => {
    void getProviders().then((r) => (r.ok ? setProviders(r.data) : setError(r.error)));
    void getSession(sessionId).then((r) => r.ok && setFaults(r.data.faults));
  }, [sessionId]);

  async function toggle(kind: keyof SessionFaults, name: ProviderName) {
    const list = faults[kind].includes(name) ? faults[kind].filter((n) => n !== name) : [...faults[kind], name];
    const next = { ...faults, [kind]: list };
    setFaults(next);
    const r = await putFaults(sessionId, next);
    if (r.ok) setFaults(r.data.faults);
    else setError(r.error);
  }

  return (
    <aside className="panel" aria-label="Provedores de IA">
      <h2>Provedores</h2>
      <p className="muted small">Tente na ordem abaixo. Ligue uma falha e mande uma mensagem para ver o fallback. Vale só para a sua sessão.</p>
      {error && <p className="error small">{error}</p>}
      <ol className="providers">
        {providers.map((p) => (
          <li key={p.name} className={p.enabled ? '' : 'disabled'}>
            <span className="provider-name">{LABELS[p.name]}</span>
            {p.enabled ? (
              <span className="toggles">
                <label>
                  <input type="checkbox" checked={faults.down.includes(p.name)} onChange={() => void toggle('down', p.name)} /> fora do ar
                </label>
                <label>
                  <input type="checkbox" checked={faults.slow.includes(p.name)} onChange={() => void toggle('slow', p.name)} /> lento
                </label>
              </span>
            ) : (
              <span className="muted small">sem chave</span>
            )}
          </li>
        ))}
      </ol>
    </aside>
  );
}
