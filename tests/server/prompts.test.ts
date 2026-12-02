import { generateAgenda, loadCatalog } from '../../src/server/agent/catalog';
import { buildClassifierMessages, buildSystemPrompt } from '../../src/server/agent/prompts';
import { INTENTS } from '../../src/server/agent/types';

const catalog = loadCatalog();
const agenda = generateAgenda(new Date('2026-12-01T12:00:00-03:00'));

test('prompt de simulação contém todos os ids, a agenda e as regras', () => {
  const p = buildSystemPrompt({ mode: 'simulacao', intent: 'busca_imovel', catalog, agenda });
  for (const l of catalog.imoveis) expect(p).toContain(`/imovel/${l.id}`);
  expect(p).toContain(agenda[0].data);
  expect(p).toContain(agenda[0].horarios[0]);
  expect(p).toContain('---BREAK---');
  expect(p).toContain('privacidade@exemplo.com.br');
  expect(p).toContain('sair da simulação');
  expect(p).toContain(catalog.imobiliaria.nome);
  expect(p).toContain(catalog.imobiliaria.corretorHumano.nome);
  expect(p).toContain('busca_imovel');
});

test('prompt de vendedor não contém o catálogo e proíbe promessas', () => {
  const p = buildSystemPrompt({ mode: 'vendedor', intent: 'outro', catalog, agenda });
  expect(p).not.toContain('/imovel/2001');
  expect(p).toMatch(/dobra suas vendas/);
  expect(p).toContain(catalog.nyoka.contatoComercial);
  expect(p).toContain(agenda[0].horarios[0]);
  expect(p).toContain('---BREAK---');
  expect(p).toContain('privacidade@exemplo.com.br');
});

test('classificador lista todas as intenções, pede JSON e inclui a mensagem', () => {
  const msgs = buildClassifierMessages('quero ver a demo', 'vendedor', [{ role: 'assistant', content: 'oi' }]);
  expect(msgs[0].role).toBe('system');
  for (const i of INTENTS) expect(msgs[0].content).toContain(i);
  expect(msgs[0].content).toMatch(/json/i);
  expect(msgs[msgs.length - 1]).toEqual({ role: 'user', content: expect.stringContaining('quero ver a demo') });
});

test('classificador: "como funciona" não é pedido de demo; pedido explícito é', () => {
  const sys = buildClassifierMessages('x', 'vendedor', [])[0].content;
  expect(sys).toMatch(/pedido_demo:[^\n]*explicitamente/);
  expect(sys).toContain('"Como a Nyoka funciona?" → outro');
  expect(sys).toContain('"Quero ver a demonstração" → pedido_demo');
});

test('simulação: lembrete de saída só na primeira resposta', () => {
  const first = buildSystemPrompt({ mode: 'simulacao', intent: 'pedido_demo', catalog, agenda, simulationJustStarted: true });
  const later = buildSystemPrompt({ mode: 'simulacao', intent: 'busca_imovel', catalog, agenda });
  expect(first).toContain('Esta é a primeira resposta da simulação');
  expect(later).toContain('Não repita o lembrete de "sair da simulação"');
  expect(later).not.toContain('Esta é a primeira resposta da simulação');
});

test('simulação: agenda só quando falam de visita e orçamento estrito', () => {
  const p = buildSystemPrompt({ mode: 'simulacao', intent: 'busca_imovel', catalog, agenda });
  expect(p).toContain('Só mostre horários quando o cliente falar em visita');
  expect(p).toMatch(/acima do orçamento.*diga quanto passa/);
});
