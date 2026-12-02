// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SecurityTab } from '../../src/web/tabs/SecurityTab';
import { TestsTab } from '../../src/web/tabs/TestsTab';
import { LogTab } from '../../src/web/tabs/LogTab';
import { AboutTab } from '../../src/web/tabs/AboutTab';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function stub(routes: (url: string, init?: RequestInit) => Response | undefined) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(url);
    return routes(url, init) ?? json(404, { error: 'não encontrado' });
  }));
  return calls;
}

test('SecurityTab mostra a query concatenada à esquerda e ? à direita', async () => {
  stub((url) => {
    if (url === '/api/security/examples') return json(200, [{ label: 'Burlar o filtro', value: "' OR '1'='1" }]);
    if (url.startsWith('/api/security/vulnerable')) return json(200, { query: "SELECT ... WHERE bairro = '' OR '1'='1'", rows: [{ id: 1, titulo: 'A' }, { id: 2, titulo: 'B' }] });
    if (url.startsWith('/api/security/safe')) return json(200, { query: 'SELECT ... WHERE bairro = ?', params: ["' OR '1'='1"], rows: [] });
    return undefined;
  });
  render(<SecurityTab />);
  fireEvent.click(await screen.findByText('Burlar o filtro'));
  expect(await screen.findByText("SELECT ... WHERE bairro = '' OR '1'='1'")).toBeTruthy();
  expect(await screen.findByText('SELECT ... WHERE bairro = ?')).toBeTruthy();
  expect(screen.getByText('2 linha(s)')).toBeTruthy();
  expect(screen.getByText('0 linha(s)')).toBeTruthy();
});

test('TestsTab mostra FALHOU e o motivo de um relatório', async () => {
  stub((url) => url === '/api/evals/latest' ? json(200, {
    running: false,
    report: {
      startedAt: '2026-12-01T10:00:00Z', finishedAt: '2026-12-01T10:01:00Z', passed: 1, failed: 1,
      results: [
        { id: 'lgpd', title: 'LGPD com canal concreto', passed: true, checks: [], transcript: [], durationMs: 1 },
        { id: 'orcamento', title: 'Respeita o orçamento', passed: false, checks: [{ description: 'Cabe no orçamento', passed: false, reason: 'Citou imóvel de 790 mil' }], transcript: [], durationMs: 1 },
      ],
    },
  }) : undefined);
  render(<TestsTab />);
  expect(await screen.findByText('FALHOU')).toBeTruthy();
  expect(screen.getByText('PASSOU')).toBeTruthy();
  expect(screen.getByText(/Citou imóvel de 790 mil/)).toBeTruthy();
});

test('TestsTab: botão Rodar testes funciona sem token e sem campo de senha', async () => {
  let runInit: RequestInit | undefined;
  stub((url, init) => {
    if (url === '/api/evals/latest') return json(404, { running: false, error: 'Nenhum relatório ainda.' });
    if (url === '/api/evals/run') { runInit = init; return json(202, { running: true }); }
    return undefined;
  });
  render(<TestsTab />);
  const button = await screen.findByText('Rodar testes');
  expect(screen.queryByLabelText('Token de administrador')).toBeNull();
  expect((button as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(button);
  expect(await screen.findByText(/Rodando os cenários com a IA real/)).toBeTruthy();
  expect(runInit?.method).toBe('POST');
});

test('LogTab renderiza uma linha por entrada da sessão', async () => {
  const entry = (requestId: string, outcome: string) => ({
    ts: '2026-12-01T12:00:00Z', requestId, sessionId: 's', mode: 'vendedor', intent: 'outro', outcome, provider: outcome === 'ok' ? 'gemini' : undefined,
    classifierAttempts: [], responderAttempts: [{ provider: 'groq', ok: false, latencyMs: 5, retry: false, error: 'HTTP 503' }],
    latencyMs: 900, inputTokens: 10, outputTokens: 5, costUsd: 0.000123, hallucinationsBlocked: [2087],
  });
  const calls = stub((url) => url.startsWith('/api/logs') ? json(200, [entry('a', 'ok'), entry('b', 'all_failed')]) : undefined);
  render(<LogTab sessionId="s" />);
  expect(await screen.findAllByRole('row')).toHaveLength(3);
  expect(calls[0]).toBe('/api/logs?sessionId=s');
  expect(screen.getByText('falhou')).toBeTruthy();
  expect(screen.getAllByText('2087')).toHaveLength(2);
});

test('AboutTab lista os achados e avisa que os dados são fictícios', () => {
  render(<AboutTab />);
  expect(screen.getByText(/Congelamento da sessão/)).toBeTruthy();
  expect(screen.getByText(/fictícios/)).toBeTruthy();
});
