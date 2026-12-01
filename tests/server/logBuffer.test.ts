import { LogBuffer, type LogEntry } from '../../src/server/logging/logBuffer';

function entry(sessionId: string, requestId: string): LogEntry {
  return {
    ts: new Date().toISOString(), requestId, sessionId, mode: 'vendedor', intent: 'outro', outcome: 'ok',
    provider: 'groq', classifierAttempts: [], responderAttempts: [], latencyMs: 1, inputTokens: 1,
    outputTokens: 1, costUsd: 0, hallucinationsBlocked: [],
  };
}

test('descarta além da capacidade, filtra por sessão e ordena do mais recente', () => {
  const lines: string[] = [];
  const log = new LogBuffer(3, (l) => lines.push(l));
  log.add(entry('a', '1'));
  log.add(entry('b', '2'));
  log.add(entry('a', '3'));
  log.add(entry('a', '4'));
  expect(log.list('a').map((e) => e.requestId)).toEqual(['4', '3']);
  expect(log.list('b').map((e) => e.requestId)).toEqual(['2']);
  expect(log.list('zzz')).toEqual([]);
  expect(lines).toHaveLength(4);
  expect(lines[0]).not.toContain('\n');
  expect(JSON.parse(lines[0]).requestId).toBe('1');
});
