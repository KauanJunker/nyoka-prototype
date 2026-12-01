import type { FastifyInstance } from 'fastify';
import { isProviderName, type Config } from '../../config.js';
import type { SessionStore } from '../../session/store.js';
import { SESSION_ID_RE } from './chat.js';

function parseList(v: unknown) {
  if (v === undefined) return [];
  if (!Array.isArray(v) || !v.every(isProviderName)) return null;
  return [...new Set(v)];
}

export function registerSessionRoutes(app: FastifyInstance, o: { sessions: SessionStore; config: Config; listProviders: () => unknown }) {
  app.get('/api/providers', async () => o.listProviders());

  app.get<{ Params: { id: string } }>('/api/session/:id', async (req, reply) => {
    if (!SESSION_ID_RE.test(req.params.id)) return reply.code(400).send({ error: 'Sessão inválida.' });
    const s = o.sessions.getOrCreate(req.params.id);
    return { mode: s.mode, faults: s.faults };
  });

  app.put<{ Params: { id: string } }>('/api/session/:id/faults', async (req, reply) => {
    if (!SESSION_ID_RE.test(req.params.id)) return reply.code(400).send({ error: 'Sessão inválida.' });
    const body = (req.body ?? {}) as { down?: unknown; slow?: unknown };
    const down = parseList(body.down);
    const slow = parseList(body.slow);
    if (!down || !slow) return reply.code(400).send({ error: 'Lista de provedores inválida.' });
    const s = o.sessions.getOrCreate(req.params.id);
    s.faults = { down, slow };
    return { faults: s.faults };
  });
}
