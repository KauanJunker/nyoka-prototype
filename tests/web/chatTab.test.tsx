// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ChatTab } from '../../src/web/tabs/ChatTab';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function stubServer(chatResponses: Response[]) {
  const chatBodies: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/providers') return json(200, [{ name: 'groq', enabled: true }, { name: 'openai', enabled: false }]);
    if (url.startsWith('/api/session/')) return json(200, { mode: 'vendedor', faults: { down: [], slow: [] } });
    if (url === '/api/chat') {
      chatBodies.push(JSON.parse(String(init?.body)));
      return chatResponses.shift()!;
    }
    return json(404, {});
  }));
  return chatBodies;
}

const reply = (parts: string[], extra = {}) => ({
  requestId: 'r1', parts, mode: 'vendedor', intent: 'outro', provider: 'gemini', latencyMs: 1500, hallucinationsBlocked: [],
  attempts: [{ provider: 'groq', ok: false, latencyMs: 1, retry: false }, { provider: 'gemini', ok: true, latencyMs: 1, retry: false }],
  ...extra,
});

test('envia, mostra uma bolha por parte e a linha de meta', async () => {
  stubServer([json(200, reply(['Olá!', 'Tudo bem?']))]);
  render(<ChatTab />);
  fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: 'oi' } });
  fireEvent.click(screen.getByText('Enviar'));
  expect(await screen.findByText('Olá!')).toBeTruthy();
  expect(screen.getByText('Tudo bem?')).toBeTruthy();
  expect(screen.getByText(/via gemini · 2 tentativas/)).toBeTruthy();
  expect(screen.getByText(/falhou: groq/)).toBeTruthy();
  expect(await screen.findByText('sem chave')).toBeTruthy();
});

test('503 mostra aviso com código e "Tentar de novo" reenvia com retry', async () => {
  const bodies = stubServer([
    json(503, { error: 'Nenhum provedor de IA respondeu. Sua conversa foi mantida; tente de novo.', requestId: 'abc-123', attempts: [] }),
    json(200, reply(['Voltei'])),
  ]);
  render(<ChatTab />);
  fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: 'apto da Rua Grauna?' } });
  fireEvent.click(screen.getByText('Enviar'));
  expect(await screen.findByText(/Sua conversa foi mantida/)).toBeTruthy();
  expect(screen.getByText(/abc-123/)).toBeTruthy();
  fireEvent.click(screen.getByText('Tentar de novo'));
  expect(await screen.findByText('Voltei')).toBeTruthy();
  expect(bodies[1]).toMatchObject({ text: 'apto da Rua Grauna?', retry: true });
  expect(screen.queryByText(/Sua conversa foi mantida/)).toBeNull();
  expect(screen.getAllByText('apto da Rua Grauna?')).toHaveLength(1);
});

test('botão Enviar desabilitado com texto vazio', () => {
  stubServer([]);
  render(<ChatTab />);
  expect((screen.getByText('Enviar') as HTMLButtonElement).disabled).toBe(true);
});

test('modo simulação troca selo e botão', async () => {
  stubServer([json(200, reply(['Bem-vindo à Horizonte'], { mode: 'simulacao' }))]);
  render(<ChatTab />);
  fireEvent.click(screen.getByText('Iniciar simulação'));
  expect(await screen.findByText('Bem-vindo à Horizonte')).toBeTruthy();
  await waitFor(() => expect(screen.getByText('Modo: simulação, corretor')).toBeTruthy());
  expect(screen.getByText('Encerrar simulação')).toBeTruthy();
});

test('não quebra quando scrollIntoView devolve uma Promise (Chromium recente)', async () => {
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function () { return Promise.resolve(); } as never;
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    stubServer([json(200, reply(['Olá!']))]);
    render(<ChatTab />);
    fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: 'oi' } });
    fireEvent.click(screen.getByText('Enviar'));
    expect(await screen.findByText('Olá!')).toBeTruthy();
    expect(errors.mock.calls.flat().join(' ')).not.toMatch(/must not return anything|destroy is not a function/);
  } finally {
    Element.prototype.scrollIntoView = original;
    errors.mockRestore();
  }
});
