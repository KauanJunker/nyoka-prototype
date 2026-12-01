import Database from 'better-sqlite3';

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

/** Banco novo em memória a cada chamada: nada persiste, nada toca disco ou rede. */
function withDb(fn: (db: Database.Database) => SqlDemoResult): SqlDemoResult {
  const db = new Database(':memory:');
  try {
    db.exec(SEED);
    return fn(db);
  } finally {
    db.close();
  }
}

function run(query: string, params?: unknown[]): SqlDemoResult {
  return withDb((db) => {
    try {
      const rows = db.prepare(query).all(...(params ?? [])) as Record<string, unknown>[];
      return { query, params, rows };
    } catch (err) {
      return { query, params, rows: [], error: (err as Error).message };
    }
  });
}

/** ERRADO de propósito: concatena o texto do usuário na query. */
export function runVulnerable(bairro: string): SqlDemoResult {
  return run(`${BASE_QUERY}'${bairro}'`);
}

/** Correção: query parametrizada; o texto do usuário nunca vira SQL. */
export function runSafe(bairro: string): SqlDemoResult {
  return run(`${BASE_QUERY}?`, [bairro]);
}
