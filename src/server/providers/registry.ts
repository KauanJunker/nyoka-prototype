import type { Config, ProviderName } from '../config.js';
import { createAnthropicProvider } from './anthropic.js';
import { createOpenAICompatibleProvider } from './openaiCompatible.js';
import type { Provider } from './types.js';

const BASE_URLS: Record<Exclude<ProviderName, 'anthropic'>, string> = {
  groq: 'https://api.groq.com/openai/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  openai: 'https://api.openai.com/v1',
};

export function buildProviders(config: Config, fetchImpl?: typeof fetch): Provider[] {
  const providers: Provider[] = [];
  for (const name of config.providerOrder) {
    const apiKey = config.keys[name];
    if (!apiKey) continue;
    const models = config.models[name];
    providers.push(
      name === 'anthropic'
        ? createAnthropicProvider({ apiKey, models, fetchImpl })
        : createOpenAICompatibleProvider({ name, baseUrl: BASE_URLS[name], apiKey, models, reasoningEffort: config.reasoningEffort[name], fetchImpl }),
    );
  }
  return providers;
}

export function listProviderStatus(config: Config): { name: ProviderName; enabled: boolean }[] {
  return config.providerOrder.map((name) => ({ name, enabled: Boolean(config.keys[name]) }));
}
