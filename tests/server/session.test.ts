import { SessionStore } from '../../src/server/session/store';
import { NO_FAULTS } from '../../src/server/resilience/faults';

test('getOrCreate cria sessão em modo vendedor sem falhas', () => {
  const s = new SessionStore().getOrCreate('a');
  expect(s).toMatchObject({ id: 'a', mode: 'vendedor', history: [], busy: false });
  expect(s.faults).toEqual(NO_FAULTS);
  s.faults.down.push('groq');
  expect(new SessionStore().getOrCreate('b').faults.down).toEqual([]); // não compartilha arrays
});

test('getOrCreate devolve a mesma sessão', () => {
  const store = new SessionStore();
  expect(store.getOrCreate('a')).toBe(store.getOrCreate('a'));
});

test('append corta nas últimas maxMessages', () => {
  const store = new SessionStore({ maxMessages: 3 });
  store.getOrCreate('a');
  for (let i = 0; i < 5; i++) store.append('a', { role: 'user', content: String(i) });
  expect(store.get('a')!.history.map((m) => m.content)).toEqual(['2', '3', '4']);
});

test('expiração por ttlMs', () => {
  let t = 0;
  const store = new SessionStore({ ttlMs: 1000, now: () => t });
  store.getOrCreate('a');
  t = 999;
  expect(store.get('a')).toBeDefined();
  t = 2100;
  expect(store.get('a')).toBeUndefined();
  expect(store.getOrCreate('a').history).toEqual([]);
});

test('restore descarta papel system e conteúdo inválido, corta e define modo', () => {
  const store = new SessionStore({ maxMessages: 2 });
  const s = store.restore('a', [
    { role: 'system', content: 'x' },
    { role: 'user', content: 'u1' },
    { role: 'assistant', content: 42 },
    { role: 'assistant', content: 'a1' },
    { role: 'user', content: 'u2' },
  ] as never, 'simulacao');
  expect(s.mode).toBe('simulacao');
  expect(s.history).toEqual([{ role: 'assistant', content: 'a1' }, { role: 'user', content: 'u2' }]);
});

test('restore com modo inválido cai em vendedor', () => {
  expect(new SessionStore().restore('a', [], 'xyz' as never).mode).toBe('vendedor');
});
