import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import { loadCatalog } from './agent/catalog.js';
import type { AgentDeps } from './agent/agent.js';
import { LogBuffer } from './logging/logBuffer.js';
import { listProviderStatus } from './providers/registry.js';
import type { Provider } from './providers/types.js';
import { SessionStore } from './session/store.js';
import { RateLimiter } from './http/rateLimiter.js';
import { registerChatRoutes } from './http/routes/chat.js';
import { registerSessionRoutes } from './http/routes/session.js';
import { registerLogRoutes } from './http/routes/logs.js';
import { registerSecurityRoutes } from './http/routes/security.js';
import { registerEvalRoutes } from './http/routes/evals.js';
import { runScenarios, type EvalReport } from '../evals/runner.js';
import { createLlmJudge } from '../evals/judge.js';

export interface AppDeps {
  config: Config;
  providers: Provider[];
  sessions?: SessionStore;
  logs?: LogBuffer;
  limiter?: RateLimiter;
  now?: () => Date;
  /** Substitui a execução real da suíte (testes). */
  runEvals?: () => Promise<EvalReport>;
  reportPath?: string;
  /** Pasta do React compilado (padrão: dist/web, ao lado de dist/server). */
  webDir?: string;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config } = deps;
  const app = Fastify({ trustProxy: (_addr: string, hop: number) => hop < config.trustProxyHops, logger: false, bodyLimit: 64 * 1024 });

  const sessions = deps.sessions ?? new SessionStore({ maxUserChars: config.maxMessageChars });
  const logs = deps.logs ?? new LogBuffer();
  const limiter = deps.limiter ?? new RateLimiter({ perKeyPerHour: config.rateLimit.perIpPerHour, globalPerDay: config.rateLimit.globalPerDay });
  const agent: AgentDeps = { providers: deps.providers, sessions, logs, catalog: loadCatalog(), timeoutMs: config.timeoutMs, now: deps.now };

  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;
    const requestId = randomUUID();
    if (status === 500) console.error(JSON.stringify({ level: 'error', requestId, message: err.message }));
    reply.code(status).send({ error: status === 500 ? 'Erro interno.' : 'Requisição inválida.', requestId });
  });

  registerChatRoutes(app, { agent, limiter, maxMessageChars: config.maxMessageChars });
  registerSessionRoutes(app, { sessions, config, listProviders: () => listProviderStatus(config) });
  registerLogRoutes(app, { logs });
  registerSecurityRoutes(app);
  registerEvalRoutes(app, {
    adminToken: config.adminToken,
    runsPerHour: config.evalRunsPerHour,
    reportPath: deps.reportPath ?? 'reports/eval-latest.json',
    runEvals:
      deps.runEvals ??
      (() =>
        runScenarios(
          { ...agent, sessions: new SessionStore(), logs: new LogBuffer(200, () => {}) },
          createLlmJudge(deps.providers, config.timeoutMs),
        )),
  });

  const webDir = deps.webDir ?? fileURLToPath(new URL('../web', import.meta.url));
  const serveWeb = config.isProduction && existsSync(webDir);
  if (serveWeb) await app.register(fastifyStatic, { root: webDir, wildcard: false });

  app.setNotFoundHandler((req, reply) => {
    if (serveWeb && req.method === 'GET' && !req.url.startsWith('/api')) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'Rota não encontrada.' });
  });

  return app;
}
