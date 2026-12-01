import { generateAgenda, loadCatalog } from '../../src/server/agent/catalog';

const catalog = loadCatalog();

test('catálogo tem 15 imóveis com ids únicos 2001..2015 e link /imovel/<id>', () => {
  const ids = catalog.imoveis.map((l) => l.id).sort((a, b) => a - b);
  expect(ids).toEqual(Array.from({ length: 15 }, (_, i) => 2001 + i));
  for (const l of catalog.imoveis) {
    expect(l.link).toBe(`/imovel/${l.id}`);
    expect(l.preco).toBeGreaterThan(0);
    expect(l.endereco).not.toMatch(/grauna/i);
  }
  expect(catalog.imobiliaria.nome).toBe('Imobiliária Horizonte (fictícia)');
});

test('Moema tem 2 quartos ≤ 600000 e > 600000', () => {
  const moema2 = catalog.imoveis.filter((l) => l.bairro === 'Moema' && l.quartos === 2);
  expect(moema2.some((l) => l.preco <= 600000)).toBe(true);
  expect(moema2.some((l) => l.preco > 600000)).toBe(true);
});

test('generateAgenda pula fim de semana', () => {
  const a = generateAgenda(new Date('2026-12-04T12:00:00-03:00')); // sexta
  expect(a[0].data).toBe('2026-12-07');
  expect(a[0].diaSemana).toBe('segunda-feira');
  expect(a).toHaveLength(5);
  expect(a.map((d) => d.data)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
  expect(a.every((d) => d.horarios.length >= 2)).toBe(true);
  expect(a.some((d) => d.horarios.length < 3)).toBe(true);
});

test('generateAgenda é determinística', () => {
  const now = new Date('2026-12-01T09:00:00-03:00');
  expect(generateAgenda(now)).toEqual(generateAgenda(now));
});
