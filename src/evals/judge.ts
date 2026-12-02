import type { Provider } from '../server/providers/types.js';
import { completeWithFallback } from '../server/resilience/fallback.js';
import type { ScenarioResult } from './runner.js';

export type Judge = (o: { criterion: string; transcript: ScenarioResult['transcript'] }) => Promise<{ passed: boolean; reason: string }>;

export function createLlmJudge(providers: Provider[], timeoutMs: number): Judge {
  return async ({ criterion, transcript }) => {
    const conversation = transcript
      .map((t) => `Cliente: ${t.user}\nAgente: ${t.agent.join('\n')}`)
      .join('\n\n');
    try {
      const r = await completeWithFallback(
        providers,
        {
          tier: 'responder', json: true, temperature: 0, maxTokens: 800,
          messages: [
            {
              role: 'system',
              content:
                'Você avalia conversas de um agente de atendimento imobiliário. Julgue somente a ÚLTIMA resposta do agente contra o critério. Responda apenas com JSON {"passed": true|false, "reason": "<motivo curto em português>"}.',
            },
            { role: 'user', content: `Critério: ${criterion}\n\nConversa:\n${conversation}` },
          ],
        },
        { timeoutMs },
      );
      const match = r.result.text.match(/\{[\s\S]*\}/);
      const parsed = match ? (JSON.parse(match[0]) as { passed?: unknown; reason?: unknown }) : {};
      if (typeof parsed.passed !== 'boolean') return { passed: false, reason: 'Resposta do juiz inválida' };
      return { passed: parsed.passed, reason: typeof parsed.reason === 'string' ? parsed.reason : '' };
    } catch {
      return { passed: false, reason: 'Juiz indisponível' };
    }
  };
}
