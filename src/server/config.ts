export type ProviderName = 'groq' | 'gemini' | 'openai' | 'anthropic';
export const PROVIDER_NAMES: ProviderName[] = ['groq', 'gemini', 'openai', 'anthropic'];

export interface ModelPair {
  classifier: string;
  responder: string;
}

export interface Config {
  port: number;
  isProduction: boolean;
  providerOrder: ProviderName[];
  keys: Partial<Record<ProviderName, string>>;
  models: Record<ProviderName, ModelPair>;
  timeoutMs: number;
  rateLimit: { perIpPerHour: number; globalPerDay: number };
  maxMessageChars: number;
  adminToken?: string;
  evalRunsPerHour: number;
}

type Env = Record<string, string | undefined>;

const DEFAULT_MODELS: Record<ProviderName, ModelPair> = {
  groq: { classifier: 'llama-3.1-8b-instant', responder: 'llama-3.3-70b-versatile' },
  gemini: { classifier: 'gemini-2.5-flash-lite', responder: 'gemini-2.5-flash' },
  openai: { classifier: 'gpt-4o-mini', responder: 'gpt-4o-mini' },
  anthropic: { classifier: 'claude-haiku-4-5', responder: 'claude-haiku-4-5' },
};

function positiveInt(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function nonEmpty(value: string | undefined): string | undefined {
  const v = value?.trim();
  return v ? v : undefined;
}

export function isProviderName(value: unknown): value is ProviderName {
  return typeof value === 'string' && (PROVIDER_NAMES as string[]).includes(value);
}

export function loadConfig(env: Env): Config {
  const order = (nonEmpty(env.PROVIDER_ORDER) ?? PROVIDER_NAMES.join(','))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const name of order) {
    if (!isProviderName(name)) throw new Error(`Provedor desconhecido em PROVIDER_ORDER: ${name}`);
  }

  const keys: Partial<Record<ProviderName, string>> = {};
  const models = {} as Record<ProviderName, ModelPair>;
  for (const name of PROVIDER_NAMES) {
    const prefix = name.toUpperCase();
    const key = nonEmpty(env[`${prefix}_API_KEY`]);
    if (key) keys[name] = key;
    models[name] = {
      classifier: nonEmpty(env[`${prefix}_CLASSIFIER_MODEL`]) ?? DEFAULT_MODELS[name].classifier,
      responder: nonEmpty(env[`${prefix}_RESPONDER_MODEL`]) ?? DEFAULT_MODELS[name].responder,
    };
  }

  return {
    port: positiveInt(env.PORT, 3000),
    isProduction: env.NODE_ENV === 'production',
    providerOrder: order as ProviderName[],
    keys,
    models,
    timeoutMs: positiveInt(env.PROVIDER_TIMEOUT_MS, 8000),
    rateLimit: {
      perIpPerHour: positiveInt(env.RATE_LIMIT_PER_IP_HOUR, 30),
      globalPerDay: positiveInt(env.RATE_LIMIT_GLOBAL_DAY, 200),
    },
    maxMessageChars: positiveInt(env.MAX_MESSAGE_CHARS, 1000),
    adminToken: nonEmpty(env.ADMIN_TOKEN),
    evalRunsPerHour: positiveInt(env.EVAL_RUNS_PER_HOUR, 3),
  };
}
