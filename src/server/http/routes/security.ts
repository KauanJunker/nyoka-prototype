import type { FastifyInstance } from 'fastify';
import { runSafe, runVulnerable, SQL_EXAMPLES } from '../../security/sqlDemo.js';

const MAX = 200;

export function registerSecurityRoutes(app: FastifyInstance) {
  app.get('/api/security/examples', async () => SQL_EXAMPLES);

  for (const [kind, fn] of [['vulnerable', runVulnerable], ['safe', runSafe]] as const) {
    app.get<{ Querystring: { bairro?: string } }>(`/api/security/${kind}`, async (req, reply) => {
      const bairro = typeof req.query.bairro === 'string' ? req.query.bairro : '';
      if (bairro.length > MAX) return reply.code(400).send({ error: `Texto muito longo (máximo ${MAX} caracteres).` });
      return fn(bairro);
    });
  }
}
