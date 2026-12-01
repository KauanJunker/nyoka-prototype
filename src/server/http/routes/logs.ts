import type { FastifyInstance } from 'fastify';
import type { LogBuffer } from '../../logging/logBuffer.js';
import { SESSION_ID_RE } from './chat.js';

export function registerLogRoutes(app: FastifyInstance, o: { logs: LogBuffer }) {
  app.get<{ Querystring: { sessionId?: string } }>('/api/logs', async (req, reply) => {
    const id = req.query.sessionId;
    if (!id || !SESSION_ID_RE.test(id)) return reply.code(400).send({ error: 'Informe sessionId.' });
    return o.logs.list(id);
  });
}
