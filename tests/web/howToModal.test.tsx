// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { App } from '../../src/web/App';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

test('modal "Como testar" aparece ao abrir o sistema', () => {
  render(<App />);
  const dialog = screen.getByRole('dialog', { name: 'Como testar' });
  expect(dialog.textContent).toContain('Iniciar simulação');
  expect(dialog.textContent).toContain('fora do ar');
  expect(dialog.textContent).toContain('Rua Grauna');
  expect(dialog.textContent).toContain('Segurança');
});

test('fechar esconde o modal e ele não volta ao recarregar na mesma aba', () => {
  const first = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Começar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  first.unmount();
  render(<App />);
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('Esc fecha o modal', () => {
  render(<App />);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('botão "Como testar" no topo reabre o modal', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Começar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Como testar' }));
  expect(screen.getByRole('dialog', { name: 'Como testar' })).toBeTruthy();
});

test('com sessionStorage bloqueado o modal aparece e fecha normalmente', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Começar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});
