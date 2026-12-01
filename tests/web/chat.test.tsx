// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react';
import { MessageBubble } from '../../src/web/components/MessageBubble';
import { getSessionId, loadHistory, saveHistory } from '../../src/web/session';

afterEach(cleanup);

test('MessageBubble do agente renderiza negrito e remove script', () => {
  render(<MessageBubble from="agent" markdown={'**[NYOKA]:** oi <img src=x onerror=alert(1)><script>x()</script>'} />);
  expect(screen.getByText('[NYOKA]:').tagName).toBe('STRONG');
  expect(document.querySelector('script')).toBeNull();
  expect(document.querySelector('[onerror]')).toBeNull();
});

test('MessageBubble do agente abre links em nova aba', () => {
  render(<MessageBubble from="agent" markdown={'Veja [o apto](/imovel/2001)'} />);
  const a = screen.getByText('o apto');
  expect(a.tagName).toBe('A');
  expect(a.getAttribute('target')).toBe('_blank');
  expect(a.getAttribute('rel')).toContain('noopener');
});

test('MessageBubble do usuário mostra asteriscos literais', () => {
  render(<MessageBubble from="user" markdown={'**oi** <b>x</b>'} />);
  expect(screen.getByText('**oi** <b>x</b>')).toBeTruthy();
  expect(document.querySelector('strong')).toBeNull();
});

test('getSessionId funciona quando o storage lança erro', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } } as unknown as Storage;
  const a = getSessionId(broken);
  expect(a).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  expect(getSessionId(broken)).toBe(a);
});

test('getSessionId com storage null', () => {
  expect(getSessionId(null)).toMatch(/^[A-Za-z0-9-]{8,64}$/);
});

test('getSessionId persiste no storage', () => {
  const store = new Map<string, string>();
  const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as unknown as Storage;
  const a = getSessionId(s);
  expect(store.get('nyoka.sessionId')).toBe(a);
  expect(getSessionId(s)).toBe(a);
});

test('saveHistory/loadHistory ida e volta; storage quebrado ou JSON ruim → vazio', () => {
  const store = new Map<string, string>();
  const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as unknown as Storage;
  saveHistory({ history: [{ role: 'user', content: 'oi' }], mode: 'simulacao' }, s);
  expect(loadHistory(s)).toEqual({ history: [{ role: 'user', content: 'oi' }], mode: 'simulacao' });
  store.set('nyoka.history', '{ruim');
  expect(loadHistory(s)).toEqual({ history: [], mode: 'vendedor' });
  const broken = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } } as unknown as Storage;
  expect(() => saveHistory({ history: [], mode: 'vendedor' }, broken)).not.toThrow();
  expect(loadHistory(broken)).toEqual({ history: [], mode: 'vendedor' });
});
