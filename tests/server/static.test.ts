import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../../src/server/app';
import { loadConfig } from '../../src/server/config';

function webDir() {
  const dir = mkdtempSync(join(tmpdir(), 'web-'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Nyoka</title>');
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'app.js'), 'console.log(1)');
  return dir;
}

test('produção: serve index, assets e cai no index para rotas do app; /api inexistente é 404 JSON', async () => {
  const app = await buildApp({ config: loadConfig({ NODE_ENV: 'production' }), providers: [], webDir: webDir() });
  for (const url of ['/', '/qualquer/coisa']) {
    const r = await app.inject({ method: 'GET', url });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toMatch(/text\/html/);
    expect(r.body).toContain('<title>Nyoka</title>');
  }
  expect((await app.inject({ method: 'GET', url: '/assets/app.js' })).body).toBe('console.log(1)');
  const api = await app.inject({ method: 'GET', url: '/api/nao-existe' });
  expect(api.statusCode).toBe(404);
  expect(api.json()).toEqual({ error: 'Rota não encontrada.' });
  expect((await app.inject({ method: 'GET', url: '/api/providers' })).statusCode).toBe(200);
});

test('fora de produção: não serve estático', async () => {
  const app = await buildApp({ config: loadConfig({}), providers: [], webDir: webDir() });
  expect((await app.inject({ method: 'GET', url: '/' })).statusCode).toBe(404);
});
