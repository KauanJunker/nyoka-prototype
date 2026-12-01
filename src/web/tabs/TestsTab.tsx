import { useCallback, useEffect, useRef, useState } from 'react';
import { getLatestEvals, runEvals, type EvalReport } from '../api';

export function TestsTab() {
  const [report, setReport] = useState<EvalReport>();
  const [running, setRunning] = useState(false);
  const [token, setToken] = useState('');
  const [message, setMessage] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const load = useCallback(async () => {
    const r = await getLatestEvals();
    if (r.ok) {
      setReport(r.data.report);
      setRunning(r.data.running);
    } else {
      setRunning(Boolean((r as unknown as { running?: boolean }).running));
    }
  }, []);

  useEffect(() => {
    void load();
    return () => clearTimeout(timer.current);
  }, [load]);

  useEffect(() => {
    if (!running) return;
    timer.current = setTimeout(() => void load(), 3000);
    return () => clearTimeout(timer.current);
  }, [running, report, load]);

  async function start() {
    setMessage(undefined);
    const r = await runEvals(token);
    if (r.ok) {
      setRunning(true);
      setMessage('Rodando os cenários com a IA real. Leva cerca de 1 minuto.');
    } else setMessage(r.error);
  }

  return (
    <section className="card">
      <h2 style={{ marginTop: 0, fontSize: 18 }}>Testes de conversa</h2>
      <p className="muted small">
        Os cenários do teste manual (orçamento, imóvel inexistente, pedido de humano, agendamento, LGPD, proteção do prompt, pedido de demo…) rodam contra o agente real. Cada um tem verificações objetivas e, quando precisa, um modelo juiz. Também roda no terminal com <code>npm run eval</code>.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input type="password" placeholder="Token de administrador" aria-label="Token de administrador" value={token} onChange={(e) => setToken(e.target.value)} />
        <button type="button" disabled={running || !token} onClick={() => void start()}>{running ? 'Rodando…' : 'Rodar testes'}</button>
      </div>
      {message && <p className="small">{message}</p>}
      {!report ? (
        <p className="muted">Nenhum relatório ainda.</p>
      ) : (
        <>
          <p>
            <strong>{report.passed}</strong> passaram, <strong>{report.failed}</strong> falharam.{' '}
            <span className="muted small">Última execução: {new Date(report.finishedAt).toLocaleString('pt-BR')}</span>
          </p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Resultado</th><th>Cenário</th><th>Detalhes</th></tr></thead>
              <tbody>
                {report.results.map((r) => (
                  <tr key={r.id}>
                    <td className={r.passed ? 'badge-pass' : 'badge-fail'}>{r.passed ? 'PASSOU' : 'FALHOU'}</td>
                    <td>{r.title}<div className="muted small">{r.id}</div></td>
                    <td className="small">
                      {r.error && <div className="error">{r.error}</div>}
                      {r.checks.map((c, i) => (
                        <div key={i}>{c.passed ? '✓' : '✗'} {c.description}{c.reason ? ` — ${c.reason}` : ''}</div>
                      ))}
                      {r.transcript.length > 0 && (
                        <details>
                          <summary>Conversa</summary>
                          {r.transcript.map((t, i) => (
                            <div key={i}><p><strong>Cliente:</strong> {t.user}</p><p><strong>Agente:</strong> {t.agent.join(' / ')}</p></div>
                          ))}
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
