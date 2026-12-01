import { useCallback, useEffect, useState } from 'react';
import { getLogs, type Attempt, type LogEntry } from '../api';

function attemptsText(list: Attempt[]) {
  return list.map((a) => `${a.ok ? '✓' : '✗'} ${a.provider}${a.retry ? ' (nova tentativa)' : ''}${a.injected ? ' [simulado]' : ''}${a.ok ? '' : `: ${a.error ?? a.kind ?? 'erro'}`}`);
}

export function LogTab({ sessionId }: { sessionId: string }) {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [error, setError] = useState<string>();
  const load = useCallback(async () => {
    const r = await getLogs(sessionId);
    if (r.ok) {
      setEntries(r.data);
      setError(undefined);
    } else setError(r.error);
  }, [sessionId]);
  useEffect(() => void load(), [load]);

  return (
    <section className="card">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Log da sua sessão</h2>
        <span className="spacer" />
        <button type="button" className="ghost" onClick={() => void load()}>Atualizar</button>
      </div>
      <p className="muted small">
        Cada mensagem gera uma linha: provedores tentados, resultado, tempo e custo. Falhas aparecem como "falhou" e a API devolve HTTP 503, nunca 200. O texto das mensagens não é guardado. O custo é o equivalente pago (no plano gratuito, o custo real é zero).
      </p>
      {error && <p className="error">{error}</p>}
      {entries.length === 0 && !error ? (
        <p className="muted">Nenhuma mensagem ainda. Converse na aba Chat e volte aqui.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Hora</th><th>Modo</th><th>Intenção</th><th>Tentativas</th><th>Resultado</th>
                <th>Tempo</th><th>Tokens</th><th>Custo (US$)</th><th>Links bloqueados</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.requestId}>
                  <td>{new Date(e.ts).toLocaleTimeString('pt-BR')}</td>
                  <td>{e.mode}{e.modeChange ? ` (${e.modeChange.from} → ${e.modeChange.to})` : ''}</td>
                  <td>{e.intent}</td>
                  <td className="small">
                    {[...attemptsText(e.classifierAttempts).map((t) => `classificador ${t}`), ...attemptsText(e.responderAttempts)].map((t, i) => (
                      <div key={i}>{t}</div>
                    ))}
                  </td>
                  <td>{e.outcome === 'ok' ? <span className="ok">ok ({e.provider})</span> : <span className="error">falhou</span>}</td>
                  <td>{(e.latencyMs / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s</td>
                  <td>{e.inputTokens + e.outputTokens}</td>
                  <td>{e.costUsd.toFixed(6)}</td>
                  <td>{e.hallucinationsBlocked.join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
