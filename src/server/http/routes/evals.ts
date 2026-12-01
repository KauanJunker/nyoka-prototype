import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { EvalReport } from '../../../evals/runner.js';
import { RateLimiter } from '../rateLimiter.js';

export function registerEvalRoutes(
  app: FastifyInstance,
  o: { adminToken?: string; runsPerHour: number; runEvals: () => Promise<EvalReport>; reportPath: string },
) {
  let running = false;
  let latest: EvalReport | undefined;
  const limiter = new RateLimiter({ perKeyPerHour: o.runsPerHour, globalPerDay: Number.MAX_SAFE_INTEGER });

  async function loadLatest(): Promise<EvalReport | undefined> {
    if (latest) return latest;
    try {
      latest = JSON.parse(await readFile(o.reportPath, 'utf8')) as EvalReport;
    } catch {
      /* ainda não há relatório */
    }
    return latest;
  }

  app.post('/api/evals/run', async (req, reply) => {
    if (!o.adminToken) return reply.code(403).send({ error: 'Execução de testes desativada neste servidor.' });
    if (req.headers['x-admin-token'] !== o.adminToken) return reply.code(401).send({ error: 'Token inválido.' });
    if (running) return reply.code(409).send({ error: 'Os testes já estão rodando.' });
    const limit = limiter.hit('admin');
    if (!limit.ok) {
      return reply.code(429).header('Retry-After', String(limit.retryAfterSec)).send({ error: 'Limite de execuções por hora atingido.', retryAfterSec: limit.retryAfterSec });
    }
    running = true;
    void o
      .runEvals()
      .then(async (report) => {
        latest = report;
        await mkdir(dirname(o.reportPath), { recursive: true });
        await writeFile(o.reportPath, JSON.stringify(report, null, 2));
      })
      .catch((err) => console.error(JSON.stringify({ level: 'error', message: `Falha nos testes: ${(err as Error).message}` })))
      .finally(() => {
        running = false;
      });
    return reply.code(202).send({ running: true });
  });

  app.get('/api/evals/latest', async (_req, reply) => {
    const report = await loadLatest();
    if (!report) return reply.code(404).send({ running, error: 'Nenhum relatório ainda.' });
    return { running, report };
  });
}
