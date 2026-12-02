import { postJson, requireText, type ModelPair, type Provider, type ProviderName } from './types.js';

interface OpenAIResponse {
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export function createOpenAICompatibleProvider(o: {
  name: ProviderName;
  baseUrl: string;
  apiKey: string;
  models: ModelPair;
  /** Ex.: 'low' para gpt-oss (Groq) e Gemini, que raciocinam e gastam max_tokens nisso. */
  reasoningEffort?: string;
  fetchImpl?: typeof fetch;
}): Provider {
  const fetchImpl = o.fetchImpl ?? fetch;
  return {
    name: o.name,
    async complete(req) {
      const model = o.models[req.tier];
      const body: Record<string, unknown> = { model, messages: req.messages };
      if (req.maxTokens !== undefined) body.max_tokens = req.maxTokens;
      if (req.temperature !== undefined) body.temperature = req.temperature;
      if (req.json) body.response_format = { type: 'json_object' };
      if (o.reasoningEffort) body.reasoning_effort = o.reasoningEffort;
      const data = (await postJson(
        o.name,
        fetchImpl,
        `${o.baseUrl}/chat/completions`,
        { Authorization: `Bearer ${o.apiKey}` },
        body,
        req.signal,
      )) as OpenAIResponse;
      const text = requireText(o.name, data.choices?.[0]?.message?.content);
      return {
        text,
        model,
        usage: { inputTokens: data.usage?.prompt_tokens ?? 0, outputTokens: data.usage?.completion_tokens ?? 0 },
      };
    },
  };
}
