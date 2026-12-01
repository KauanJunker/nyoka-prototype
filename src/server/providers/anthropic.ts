import { postJson, requireText, type ChatMessage, type ModelPair, type Provider } from './types.js';

interface AnthropicResponse {
  content?: { type: string; text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
}

function toAnthropicMessages(messages: ChatMessage[]) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const merged: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.content += `\n\n${m.content}`;
    else merged.push({ role: m.role, content: m.content });
  }
  return { system, messages: merged };
}

export function createAnthropicProvider(o: { apiKey: string; models: ModelPair; fetchImpl?: typeof fetch }): Provider {
  const fetchImpl = o.fetchImpl ?? fetch;
  return {
    name: 'anthropic',
    async complete(req) {
      const model = o.models[req.tier];
      const { system, messages } = toAnthropicMessages(req.messages);
      const body: Record<string, unknown> = { model, max_tokens: req.maxTokens ?? 1024, messages };
      if (system) body.system = system;
      if (req.temperature !== undefined) body.temperature = req.temperature;
      const data = (await postJson(
        'anthropic',
        fetchImpl,
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': o.apiKey, 'anthropic-version': '2023-06-01' },
        body,
        req.signal,
      )) as AnthropicResponse;
      const text = requireText('anthropic', data.content?.filter((c) => c.type === 'text').map((c) => c.text ?? '').join(''));
      return {
        text,
        model,
        usage: { inputTokens: data.usage?.input_tokens ?? 0, outputTokens: data.usage?.output_tokens ?? 0 },
      };
    },
  };
}
