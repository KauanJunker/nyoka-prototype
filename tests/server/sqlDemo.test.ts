import { runSafe, runVulnerable, SQL_EXAMPLES } from '../../src/server/security/sqlDemo';
import { buildApp } from '../../src/server/app';
import { loadConfig } from '../../src/server/config';

test("vulnerável: ' OR '1'='1 devolve todos os imóveis", () => {
  const r = runVulnerable("' OR '1'='1");
  expect(r.rows).toHaveLength(6);
  expect(r.query).toBe("SELECT id, titulo, bairro, preco FROM imoveis WHERE bairro = '' OR '1'='1'");
});

test('seguro: mesmo texto devolve 0 linhas e usa parâmetro', () => {
  const r = runSafe("' OR '1'='1");
  expect(r.rows).toHaveLength(0);
  expect(r.params).toEqual(["' OR '1'='1"]);
  expect(r.query).toBe('SELECT id, titulo, bairro, preco FROM imoveis WHERE bairro = ?');
});

test('vulnerável: UNION vaza usuarios fictícios; seguro não', () => {
  expect(SQL_EXAMPLES.map((e) => e.value)).toEqual([
    'Moema', "' OR '1'='1", "' UNION SELECT id, nome, email, senha_hash FROM usuarios --", "'; DROP TABLE imoveis; --",
  ]);
  expect(JSON.stringify(runVulnerable(SQL_EXAMPLES[2].value).rows)).toContain('@exemplo.com.br');
  expect(runSafe(SQL_EXAMPLES[2].value).rows).toEqual([]);
});

test('DROP em múltiplas instruções vira erro, não exceção, e a próxima chamada funciona', () => {
  const r = runVulnerable(SQL_EXAMPLES[3].value);
  expect(r.error).toBeTruthy();
  expect(r.rows).toEqual([]);
  expect(runVulnerable('Moema').rows.length).toBeGreaterThan(0);
});

test('Moema funciona nos dois lados', () => {
  expect(runVulnerable('Moema').rows).toEqual(runSafe('Moema').rows);
  expect(runSafe('Moema').rows.length).toBe(2);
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
