import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../../src/server/app';
import { loadConfig } from '../../src/server/config';
import type { EvalReport } from '../../src/evals/runner';

const report: EvalReport = { startedAt: 'a', finishedAt: 'b', passed: 1, failed: 0, results: [] };

async function app(env: Record<string, string>, runEvals = async () => report) {
  const reportPath = join(mkdtempSync(join(tmpdir(), 'evals-')), 'eval-latest.json');
  return buildApp({ config: loadConfig(env), providers: [], runEvals, reportPath });
}
async function waitIdle(a: Awaited<ReturnType<typeof app>>) {
  for (let t = 0; t < 200; t++) {
    const r = await a.inject({ method: 'GET', url: '/api/evals/latest' });
    if (r.statusCode === 200 && !r.json().running) return;
    await new Promise((res) => setTimeout(res, 10));
  }
}
const run = (token?: string) => ({ method: 'POST' as const, url: '/api/evals/run', headers: token ? { 'x-admin-token': token } : {} });

test('sem token e sem ADMIN_TOKEN no servidor → 202: qualquer um roda', async () => {
  const a = await app({});
  expect((await a.inject(run())).statusCode).toBe(202);
  await waitIdle(a);
  const latest = await a.inject({ method: 'GET', url: '/api/evals/latest' });
  expect(latest.statusCode).toBe(200);
  expect(latest.json()).toEqual({ running: false, report });
});

test('com ADMIN_TOKEN no servidor, rodar sem token também funciona → 202', async () => {
  const a = await app({ ADMIN_TOKEN: 'tok' });
  expect((await a.inject(run())).statusCode).toBe(202);
});

test('4ª execução na hora → 429', async () => {
  const a = await app({});
  for (let i = 0; i < 3; i++) {
    expect((await a.inject(run())).statusCode).toBe(202);
    await waitIdle(a); // o próximo pedido deve cair no limite, não no 409
  }
  expect((await a.inject(run())).statusCode).toBe(429);
});

test('execução em andamento → 409 e latest running true', async () => {
  let release!: () => void;
  const a = await app({}, () => new Promise<EvalReport>((res) => { release = () => res(report); }));
  expect((await a.inject(run())).statusCode).toBe(202);
  expect((await a.inject(run())).statusCode).toBe(409);
  expect((await a.inject({ method: 'GET', url: '/api/evals/latest' })).json()).toMatchObject({ running: true });
  release();
});

test('latest sem relatório → 404', async () => {
  const r = await (await app({})).inject({ method: 'GET', url: '/api/evals/latest' });
  expect(r.statusCode).toBe(404);
  expect(r.json()).toMatchObject({ running: false });
});
