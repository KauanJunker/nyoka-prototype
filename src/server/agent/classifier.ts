import { buildClassifierMessages } from './prompts.js';
import { INTENTS, type AgentMode, type Intent } from './types.js';
import type { ChatMessage, Provider } from '../providers/types.js';
import { AllProvidersFailedError, completeWithFallback, type Attempt } from '../resilience/fallback.js';

function parseIntent(text: string): Intent {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return 'outro';
  try {
    const value = (JSON.parse(match[0]) as { intent?: unknown }).intent;
    return INTENTS.includes(value as Intent) ? (value as Intent) : 'outro';
  } catch {
    return 'outro';
  }
}

/** Classifica a intenção com o modelo barato. Nunca lança: em falha, segue com 'outro'. */
export async function classifyIntent(
  providers: Provider[],
  o: { text: string; mode: AgentMode; recent: ChatMessage[]; timeoutMs: number },
): Promise<{ intent: Intent; attempts: Attempt[]; usage?: { model: string; inputTokens: number; outputTokens: number } }> {
  try {
    const r = await completeWithFallback(
      providers,
      { tier: 'classifier', json: true, temperature: 0, maxTokens: 300, messages: buildClassifierMessages(o.text, o.mode, o.recent) },
      { timeoutMs: o.timeoutMs },
    );
    return { intent: parseIntent(r.result.text), attempts: r.attempts, usage: { model: r.result.model, ...r.result.usage } };
  } catch (err) {
    return { intent: 'outro', attempts: err instanceof AllProvidersFailedError ? err.attempts : [] };
  }
}
