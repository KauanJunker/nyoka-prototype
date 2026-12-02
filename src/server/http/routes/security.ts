import type { FastifyInstance } from 'fastify';
import { runSafe, runVulnerable, SQL_EXAMPLES } from '../../security/sqlDemo.js';
import { RateLimiter } from '../rateLimiter.js';

const MAX = 200;

export function registerSecurityRoutes(app: FastifyInstance, o: { limiter?: RateLimiter } = {}) {
  const limiter = o.limiter ?? new RateLimiter({ perKeyPerHour: 60, globalPerDay: 5000 });

  app.get('/api/security/examples', async () => SQL_EXAMPLES);

  for (const [kind, fn] of [['vulnerable', runVulnerable], ['safe', runSafe]] as const) {
    app.get<{ Querystring: { bairro?: string } }>(`/api/security/${kind}`, async (req, reply) => {
      const bairro = typeof req.query.bairro === 'string' ? req.query.bairro : '';
      if (bairro.length > MAX) return reply.code(400).send({ error: `Texto muito longo (máximo ${MAX} caracteres).` });
      const limit = limiter.hit(req.ip);
      if (!limit.ok) {
        return reply.code(429).header('Retry-After', String(limit.retryAfterSec)).send({ error: 'Limite de buscas da demo atingido. Tente mais tarde.', retryAfterSec: limit.retryAfterSec });
      }
      return fn(bairro);
    });
  }
}
