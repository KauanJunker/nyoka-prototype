import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';

export interface SqlDemoResult {
  query: string;
  params?: unknown[];
  rows: Record<string, unknown>[];
  error?: string;
}

export const SQL_EXAMPLES: { label: string; value: string }[] = [
  { label: 'Busca normal', value: 'Moema' },
  { label: 'Burlar o filtro', value: "' OR '1'='1" },
  { label: 'Vazar outra tabela', value: "' UNION SELECT id, nome, email, senha_hash FROM usuarios --" },
  { label: 'Apagar tabela', value: "'; DROP TABLE imoveis; --" },
];

const SEED = `
CREATE TABLE imoveis (id INTEGER PRIMARY KEY, titulo TEXT, bairro TEXT, preco INTEGER);
INSERT INTO imoveis VALUES
  (1, 'Apto 2 quartos perto do parque', 'Moema', 585000),
  (2, 'Apto 2 quartos com varanda', 'Moema', 790000),
  (3, 'Studio perto do metrô', 'Pinheiros', 420000),
  (4, 'Apto reformado', 'Vila Mariana', 560000),
  (5, 'Casa de vila', 'Vila Madalena', 1650000),
  (6, 'Apto com lazer completo', 'Butantã', 520000);
CREATE TABLE usuarios (id INTEGER PRIMARY KEY, nome TEXT, email TEXT, senha_hash TEXT);
INSERT INTO usuarios VALUES
  (1, 'Ana Fictícia', 'ana@exemplo.com.br', 'hash-falso-1a2b3c'),
  (2, 'Bruno Fictício', 'bruno@exemplo.com.br', 'hash-falso-4d5e6f'),
  (3, 'Admin Fictício', 'admin@exemplo.com.br', 'hash-falso-7a8b9c');
`;

const BASE_QUERY = 'SELECT id, titulo, bairro, preco FROM imoveis WHERE bairro = ';
const TIMEOUT_MS = 1000;
const MAX_CONCURRENT = 4;
const MAX_ROWS = 100;

// Código da thread: banco novo em memória, uma consulta, resultado de volta. Nada toca disco ou rede.
const WORKER_CODE = `
const { parentPort, workerData } = require('node:worker_threads');
const Database = require(workerData.driver);
const db = new Database(':memory:');
try {
  db.exec(workerData.seed);
  const rows = db.prepare(workerData.query).all(...workerData.params);
  parentPort.postMessage({ rows: rows.slice(0, workerData.maxRows) });
} catch (err) {
  parentPort.postMessage({ error: String(err && err.message ? err.message : err) });
} finally {
  db.close();
}
`;

const driver = createRequire(import.meta.url).resolve('better-sqlite3');
let running = 0;

/**
 * Roda a consulta numa thread separada com limite de tempo: better-sqlite3 é síncrono,
 * e uma consulta maliciosa (CTE recursiva, produto cartesiano) travaria o servidor inteiro.
 */
function run(query: string, params?: unknown[]): Promise<SqlDemoResult> {
  if (running >= MAX_CONCURRENT) {
    return Promise.resolve({ query, params, rows: [], error: 'Demo ocupada, tente de novo em instantes.' });
  }
  running++;
  return new Promise<SqlDemoResult>((resolve) => {
    let settled = false;
    const worker = new Worker(WORKER_CODE, {
      eval: true,
      workerData: { driver, seed: SEED, query, params: params ?? [], maxRows: MAX_ROWS },
      resourceLimits: { maxOldGenerationSizeMb: 64 },
    });
    const finish = (r: Omit<SqlDemoResult, 'query' | 'params'>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      running--;
      void worker.terminate();
      resolve({ query, params, rows: r.rows ?? [], ...(r.error ? { error: r.error } : {}) });
    };
    const timer = setTimeout(() => finish({ rows: [], error: `Consulta interrompida: passou de ${TIMEOUT_MS / 1000} s.` }), TIMEOUT_MS);
    worker.once('message', (m: { rows?: Record<string, unknown>[]; error?: string }) => finish({ rows: m.rows ?? [], error: m.error }));
    worker.once('error', (err) => finish({ rows: [], error: err.message }));
    worker.once('exit', () => finish({ rows: [], error: 'Consulta encerrada sem resultado.' }));
  });
}

/** ERRADO de propósito: concatena o texto do usuário na query. */
export function runVulnerable(bairro: string): Promise<SqlDemoResult> {
  return run(`${BASE_QUERY}'${bairro}'`);
}

/** Correção: query parametrizada; o texto do usuário nunca vira SQL. */
export function runSafe(bairro: string): Promise<SqlDemoResult> {
  return run(`${BASE_QUERY}?`, [bairro]);
}
