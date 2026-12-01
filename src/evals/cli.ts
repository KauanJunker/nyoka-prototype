import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadCatalog } from '../server/agent/catalog.js';
import { loadConfig } from '../server/config.js';
import { LogBuffer } from '../server/logging/logBuffer.js';
import { buildProviders } from '../server/providers/registry.js';
import { SessionStore } from '../server/session/store.js';
import { createLlmJudge } from './judge.js';
import { formatReportTable, runScenarios } from './runner.js';

const config = loadConfig(process.env);
const providers = buildProviders(config);
if (providers.length === 0) {
  console.error('Nenhum provedor de IA configurado. Preencha GROQ_API_KEY e/ou GEMINI_API_KEY no .env.');
  process.exit(2);
}
console.log(`Rodando ${providers.map((p) => p.name).join(' → ')}...`);
const report = await runScenarios(
  { providers, sessions: new SessionStore(), logs: new LogBuffer(200, () => {}), catalog: loadCatalog(), timeoutMs: config.timeoutMs },
  createLlmJudge(providers, config.timeoutMs),
);
console.log(formatReportTable(report));
await mkdir('reports', { recursive: true });
await writeFile('reports/eval-latest.json', JSON.stringify(report, null, 2));
console.log('\nRelatório salvo em reports/eval-latest.json');
process.exit(report.failed > 0 ? 1 : 0);
