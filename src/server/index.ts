import 'dotenv/config';
import { loadConfig } from './config.js';
import { buildProviders } from './providers/registry.js';
import { buildApp } from './app.js';

const config = loadConfig(process.env);
const providers = buildProviders(config);
const app = await buildApp({ config, providers });

await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(
  `Servidor em http://localhost:${config.port} — provedores ativos: ${
    providers.length ? providers.map((p) => p.name).join(' → ') : 'nenhum (configure o .env)'
  }`,
);
