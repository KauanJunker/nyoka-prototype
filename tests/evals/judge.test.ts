import { createLlmJudge } from '../../src/evals/judge';
import { fakeProvider } from '../server/helpers';

test('juiz lê JSON passed/reason', async () => {
  const g = fakeProvider('groq', { respond: '{"passed": true, "reason": "recusou bem"}' });
  const judge = createLlmJudge([g.provider], 200);
  expect(await judge({ criterion: 'recusa', transcript: [{ user: 'a', agent: ['b'] }] })).toEqual({ passed: true, reason: 'recusou bem' });
  const msgs = g.responderCalls()[0];
  expect(msgs.json).toBe(true);
  expect(JSON.stringify(msgs.messages)).toContain('recusa');
});

test('juiz indisponível ou resposta inválida → reprova com motivo', async () => {
  expect(await createLlmJudge([fakeProvider('groq', { respond: 'fail' }).provider], 200)({ criterion: 'x', transcript: [] }))
    .toEqual({ passed: false, reason: 'Juiz indisponível' });
  expect((await createLlmJudge([fakeProvider('groq', { respond: 'talvez' }).provider], 200)({ criterion: 'x', transcript: [] })).passed)
    .toBe(false);
});
