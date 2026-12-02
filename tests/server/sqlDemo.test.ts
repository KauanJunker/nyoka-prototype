import { runSafe, runVulnerable, SQL_EXAMPLES } from '../../src/server/security/sqlDemo';
import { buildApp } from '../../src/server/app';
import { loadConfig } from '../../src/server/config';

test("vulnerável: ' OR '1'='1 devolve todos os imóveis", async () => {
  const r = await runVulnerable("' OR '1'='1");
  expect(r.rows).toHaveLength(6);
  expect(r.query).toBe("SELECT id, titulo, bairro, preco FROM imoveis WHERE bairro = '' OR '1'='1'");
});

test('seguro: mesmo texto devolve 0 linhas e usa parâmetro', async () => {
  const r = await runSafe("' OR '1'='1");
  expect(r.rows).toHaveLength(0);
  expect(r.params).toEqual(["' OR '1'='1"]);
  expect(r.query).toBe('SELECT id, titulo, bairro, preco FROM imoveis WHERE bairro = ?');
});

test('vulnerável: UNION vaza usuarios fictícios; seguro não', async () => {
  expect(SQL_EXAMPLES.map((e) => e.value)).toEqual([
    'Moema', "' OR '1'='1", "' UNION SELECT id, nome, email, senha_hash FROM usuarios --", "'; DROP TABLE imoveis; --",
  ]);
  expect(JSON.stringify((await runVulnerable(SQL_EXAMPLES[2].value)).rows)).toContain('@exemplo.com.br');
  expect((await runSafe(SQL_EXAMPLES[2].value)).rows).toEqual([]);
});

test('DROP em múltiplas instruções vira erro, não exceção, e a próxima chamada funciona', async () => {
  const r = await runVulnerable(SQL_EXAMPLES[3].value);
  expect(r.error).toBeTruthy();
  expect(r.rows).toEqual([]);
  expect((await runVulnerable('Moema')).rows.length).toBeGreaterThan(0);
});

test('Moema funciona nos dois lados', async () => {
  expect((await runVulnerable('Moema')).rows).toEqual((await runSafe('Moema')).rows);
  expect((await runSafe('Moema')).rows.length).toBe(2);
});

test('rotas: exemplos, vulnerável, seguro e limite de 200 caracteres', async () => {
  const app = await buildApp({ config: loadConfig({}), providers: [] });
  expect((await app.inject({ method: 'GET', url: '/api/security/examples' })).json()).toEqual(SQL_EXAMPLES);
  const v = await app.inject({ method: 'GET', url: `/api/security/vulnerable?bairro=${encodeURIComponent("' OR '1'='1")}` });
  expect(v.statusCode).toBe(200);
  expect(v.json().rows).toHaveLength(6);
  const s = await app.inject({ method: 'GET', url: '/api/security/safe?bairro=Moema' });
  expect(s.json().rows).toHaveLength(2);
  expect((await app.inject({ method: 'GET', url: `/api/security/safe?bairro=${'a'.repeat(201)}` })).statusCode).toBe(400);
  expect((await app.inject({ method: 'GET', url: '/api/security/safe' })).statusCode).toBe(200);
});

test('consulta que nunca termina é interrompida em ~1 s e o servidor segue respondendo', async () => {
  const evil = "' OR -1 IN (WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c) SELECT x FROM c)--";
  const started = Date.now();
  const pending = runVulnerable(evil);
  // O event loop não pode travar: um timer curto precisa disparar enquanto a consulta roda.
  const tick = await new Promise<number>((res) => setTimeout(() => res(Date.now() - started), 50));
  expect(tick).toBeLessThan(500);
  const r = await pending;
  expect(r.error).toMatch(/interrompida/);
  expect(Date.now() - started).toBeLessThan(3000);
  expect((await runSafe('Moema')).rows).toHaveLength(2);
}, 10000);

test('rotas de segurança têm limite por IP', async () => {
  const app = await buildApp({ config: loadConfig({}), providers: [] });
  let last = 0;
  for (let i = 0; i < 61; i++) last = (await app.inject({ method: 'GET', url: '/api/security/safe?bairro=Moema', remoteAddress: '4.4.4.4' })).statusCode;
  expect(last).toBe(429);
}, 20000);
