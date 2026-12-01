import type { FastifyInstance } from 'fastify';
import { AgentFailure, handleMessage, type AgentDeps } from '../../agent/agent.js';
import { isAgentMode } from '../../agent/types.js';
import type { ChatMessage } from '../../providers/types.js';
import type { RateLimiter } from '../rateLimiter.js';

export const SESSION_ID_RE = /^[A-Za-z0-9-]{1,64}$/;

interface ChatBody {
  sessionId?: unknown;
  text?: unknown;
  retry?: unknown;
  history?: unknown;
  mode?: unknown;
}

export function registerChatRoutes(app: FastifyInstance, o: { agent: AgentDeps; limiter: RateLimiter; maxMessageChars: number }) {
  app.post('/api/chat', async (req, reply) => {
    const body = (req.body ?? {}) as ChatBody;
    if (typeof body.sessionId !== 'string' || !SESSION_ID_RE.test(body.sessionId)) {
      return reply.code(400).send({ error: 'Sessão inválida.' });
    }
    if (typeof body.text !== 'string' || body.text.trim() === '') {
      return reply.code(400).send({ error: 'Mensagem vazia.' });
    }
    const text = body.text.trim();
    if (text.length > o.maxMessageChars) {
      return reply.code(400).send({ error: `Mensagem muito longa (máximo ${o.maxMessageChars} caracteres).` });
    }

    const limit = o.limiter.hit(req.ip);
    if (!limit.ok) {
      const error =
        limit.scope === 'ip'
          ? 'Você atingiu o limite de mensagens desta demonstração. Tente de novo mais tarde.'
          : 'A demonstração atingiu o limite diário de mensagens. Tente de novo amanhã.';
      return reply.code(429).header('Retry-After', String(limit.retryAfterSec)).send({ error, retryAfterSec: limit.retryAfterSec });
    }

    const { sessions } = o.agent;
    if (!sessions.get(body.sessionId) && Array.isArray(body.history)) {
      sessions.restore(body.sessionId, body.history as ChatMessage[], isAgentMode(body.mode) ? body.mode : 'vendedor');
    }
    const session = sessions.getOrCreate(body.sessionId);
    if (session.busy) {
      return reply.code(409).send({ error: 'Ainda estou respondendo a mensagem anterior.' });
    }

    session.busy = true;
    try {
      return await handleMessage(o.agent, { sessionId: session.id, text, retry: body.retry === true });
    } catch (err) {
      if (err instanceof AgentFailure) {
        const error =
          o.agent.providers.length === 0
            ? 'Nenhum provedor de IA configurado.'
            : 'Nenhum provedor de IA respondeu. Sua conversa foi mantida; tente de novo.';
        return reply.code(503).send({ error, requestId: err.requestId, attempts: err.attempts });
      }
      throw err;
    } finally {
      session.busy = false;
    }
  });
}
