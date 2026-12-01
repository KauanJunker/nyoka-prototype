import { useEffect, useState } from 'react';
import { getSecurityExamples, runSecurity, type SqlDemoResult } from '../api';

function ResultTable({ result }: { result: SqlDemoResult }) {
  if (result.error) return <p className="error small">Erro do banco: {result.error}</p>;
  if (result.rows.length === 0) return <p className="muted small">Nenhuma linha.</p>;
  const cols = Object.keys(result.rows[0]);
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {result.rows.map((row, i) => <tr key={i}>{cols.map((c) => <td key={c}>{String(row[c])}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

function Side({ title, note, result }: { title: string; note: string; result?: SqlDemoResult }) {
  return (
    <div className="card" style={{ marginBottom: 0 }}>
      <h3 style={{ marginTop: 0, fontSize: 16 }}>{title}</h3>
      <p className="muted small">{note}</p>
      {result && (
        <>
          <pre>{result.query}</pre>
          {result.params && <p className="small">Parâmetros: <code>{JSON.stringify(result.params)}</code></p>}
          <p className="small"><strong>{result.rows.length} linha(s)</strong></p>
          <ResultTable result={result} />
        </>
      )}
    </div>
  );
}

export function SecurityTab() {
  const [examples, setExamples] = useState<{ label: string; value: string }[]>([]);
  const [bairro, setBairro] = useState('Moema');
  const [vuln, setVuln] = useState<SqlDemoResult>();
  const [safe, setSafe] = useState<SqlDemoResult>();
  const [error, setError] = useState<string>();

  useEffect(() => void getSecurityExamples().then((r) => r.ok && setExamples(r.data)), []);

  async function run(value: string) {
    setBairro(value);
    const [v, s] = await Promise.all([runSecurity('vulnerable', value), runSecurity('safe', value)]);
    if (!v.ok || !s.ok) return setError((!v.ok ? v : (s as { error: string })).error);
    setError(undefined);
    setVuln(v.data);
    setSafe(s.data);
  }

  return (
    <section>
      <div className="card">
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Demo de SQL injection</h2>
        <p className="muted small">
          Banco SQLite em memória com dados fictícios, recriado a cada busca. Nada aqui toca o sistema da Nyoka. A mesma busca roda nos dois lados: à esquerda a query é montada colando o texto do usuário; à direita o texto vai como parâmetro.
        </p>
        <form style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); void run(bairro); }}>
          <input value={bairro} maxLength={200} onChange={(e) => setBairro(e.target.value)} aria-label="Bairro" style={{ flex: '1 1 220px' }} />
          <button type="submit">Buscar</button>
        </form>
        <div className="examples">
          {examples.map((ex) => (
            <button key={ex.label} type="button" className="ghost" title={ex.value} onClick={() => void run(ex.value)}>{ex.label}</button>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
      </div>
      <div className="sql-grid">
        <Side title="Vulnerável (texto concatenado)" note="O texto do usuário vira parte do SQL." result={vuln} />
        <Side title="Corrigido (query parametrizada)" note="O texto do usuário é só um valor; nunca vira SQL." result={safe} />
      </div>
    </section>
  );
}
