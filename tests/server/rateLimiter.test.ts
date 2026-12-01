import { RateLimiter } from '../../src/server/http/rateLimiter';

test('30 hits do mesmo IP ok, 31º bloqueado por ip', () => {
  const rl = new RateLimiter({ perKeyPerHour: 30, globalPerDay: 200, now: () => 0 });
  for (let i = 0; i < 30; i++) expect(rl.hit('1.1.1.1')).toEqual({ ok: true });
  const r = rl.hit('1.1.1.1');
  expect(r).toMatchObject({ ok: false, scope: 'ip' });
  if (!r.ok) expect(r.retryAfterSec).toBeGreaterThan(0);
  expect(rl.hit('2.2.2.2')).toEqual({ ok: true });
});

test('IPs diferentes somam no global', () => {
  const rl = new RateLimiter({ perKeyPerHour: 30, globalPerDay: 5, now: () => 0 });
  for (let i = 0; i < 5; i++) expect(rl.hit(`ip${i}`).ok).toBe(true);
  expect(rl.hit('outro')).toMatchObject({ ok: false, scope: 'global' });
});

test('janela expira', () => {
  let t = 0;
  const rl = new RateLimiter({ perKeyPerHour: 1, globalPerDay: 2, now: () => t });
  expect(rl.hit('a').ok).toBe(true);
  expect(rl.hit('a').ok).toBe(false);
  t = 60 * 60 * 1000 + 1;
  expect(rl.hit('a').ok).toBe(true);
  expect(rl.hit('b')).toMatchObject({ ok: false, scope: 'global' });
  t = 24 * 60 * 60 * 1000 + 2;
  expect(rl.hit('b').ok).toBe(true);
});

test('hit bloqueado não conta', () => {
  let t = 0;
  const rl = new RateLimiter({ perKeyPerHour: 1, globalPerDay: 100, now: () => t });
  rl.hit('a');
  for (let i = 0; i < 5; i++) rl.hit('a');
  t = 60 * 60 * 1000 + 1;
  expect(rl.hit('a').ok).toBe(true);
});
