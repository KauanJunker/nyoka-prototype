import { ProviderError, type ChatMessage, type CompletionRequest, type Provider, type ProviderName } from '../../src/server/providers/types';

export interface FakeScript {
  intent?: string | ((text: string) => string) | 'fail' | 'garbage';
  respond?: string | ((messages: ChatMessage[]) => string) | 'fail';
}

/** Provedor falso: no tier classificador devolve {"intent": ...}; no de resposta, o texto roteirizado. */
export function fakeProvider(name: ProviderName, script: FakeScript) {
  const calls: CompletionRequest[] = [];
  const provider: Provider = {
    name,
    async complete(req) {
      calls.push(req);
      if (req.tier === 'classifier') {
        if (script.intent === 'fail') throw new ProviderError('HTTP 500', name, 'http', 500);
        if (script.intent === 'garbage') return { text: 'não sei', model: `${name}-small`, usage: { inputTokens: 5, outputTokens: 1 } };
        const last = req.messages[req.messages.length - 1].content;
        const intent = typeof script.intent === 'function' ? script.intent(last) : script.intent ?? 'outro';
        return { text: JSON.stringify({ intent }), model: `${name}-small`, usage: { inputTokens: 5, outputTokens: 1 } };
      }
      if (script.respond === 'fail') throw new ProviderError('HTTP 503', name, 'http', 503);
      const text = typeof script.respond === 'function' ? script.respond(req.messages) : script.respond ?? `resposta ${name}`;
      return { text, model: `${name}-big`, usage: { inputTokens: 100, outputTokens: 20 } };
    },
  };
  return { provider, calls, responderCalls: () => calls.filter((c) => c.tier === 'responder') };
}
