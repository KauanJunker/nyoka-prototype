import { loadConfig } from '../../src/server/config';

test('defaults', () => {
  const c = loadConfig({});
  expect(c.port).toBe(3000);
  expect(c.isProduction).toBe(false);
  expect(c.providerOrder).toEqual(['groq', 'gemini', 'openai', 'anthropic']);
  expect(c.timeoutMs).toBe(8000);
  expect(c.rateLimit).toEqual({ perIpPerHour: 30, globalPerDay: 200 });
  expect(c.maxMessageChars).toBe(1000);
  expect(c.evalRunsPerHour).toBe(3);
  expect(c.adminToken).toBeUndefined();
  expect(c.models.groq).toEqual({ classifier: 'llama-3.1-8b-instant', responder: 'llama-3.3-70b-versatile' });
  expect(c.models.gemini).toEqual({ classifier: 'gemini-2.5-flash-lite', responder: 'gemini-2.5-flash' });
  expect(c.models.openai).toEqual({ classifier: 'gpt-4o-mini', responder: 'gpt-4o-mini' });
  expect(c.models.anthropic).toEqual({ classifier: 'claude-haiku-4-5', responder: 'claude-haiku-4-5' });
  expect(c.keys).toEqual({});
});

test('env overrides and empty keys ignored', () => {
  const c = loadConfig({
    PROVIDER_ORDER: 'gemini, groq', GROQ_API_KEY: 'g', GEMINI_API_KEY: '', GROQ_RESPONDER_MODEL: 'x',
    PORT: '8080', NODE_ENV: 'production', ADMIN_TOKEN: 'tok', RATE_LIMIT_PER_IP_HOUR: '5',
  });
  expect(c.providerOrder).toEqual(['gemini', 'groq']);
  expect(c.keys).toEqual({ groq: 'g' });
  expect(c.models.groq.responder).toBe('x');
  expect(c.port).toBe(8080);
  expect(c.isProduction).toBe(true);
  expect(c.adminToken).toBe('tok');
  expect(c.rateLimit.perIpPerHour).toBe(5);
});

test('invalid numbers fall back to defaults', () => {
  expect(loadConfig({ PROVIDER_TIMEOUT_MS: 'abc', MAX_MESSAGE_CHARS: '-3' })).toMatchObject({ timeoutMs: 8000, maxMessageChars: 1000 });
});

test('unknown provider in order throws', () => {
  expect(() => loadConfig({ PROVIDER_ORDER: 'groq,foo' })).toThrow(/foo/);
});
