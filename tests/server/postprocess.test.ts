import { splitBreaks, stripUnknownListingLinks } from '../../src/server/agent/postprocess';

test('splitBreaks', () => {
  expect(splitBreaks('Oi!\n---BREAK---\nTudo bem?')).toEqual(['Oi!', 'Tudo bem?']);
  expect(splitBreaks('a --- break --- b')).toEqual(['a', 'b']);
  expect(splitBreaks('---BREAK---a---BREAK------BREAK---')).toEqual(['a']);
  expect(splitBreaks('sem marcador')).toEqual(['sem marcador']);
  expect(splitBreaks('   ')).toEqual([]);
});

test('stripUnknownListingLinks remove link markdown e caminho inválidos', () => {
  const ids = new Set([2001]);
  expect(stripUnknownListingLinks('Veja [este](https://nyoka.com.br/imovel/2087) e /imovel/2001', ids))
    .toEqual({ text: 'Veja este e /imovel/2001', removedIds: [2087] });
  expect(stripUnknownListingLinks('Link: nyoka.com.br/imovel/2087.', ids).text).toBe('Link: (link indisponível).');
  expect(stripUnknownListingLinks('Link: https://www.exemplo.com/imovel/9999', ids).text).toBe('Link: (link indisponível)');
  expect(stripUnknownListingLinks('Link: /imovel/9999 ok', ids).text).toBe('Link: (link indisponível) ok');
});

test('stripUnknownListingLinks mantém links válidos, inclusive markdown', () => {
  const ids = new Set([2001, 2002]);
  const text = 'Opções: [apto](/imovel/2001) e https://x.com/imovel/2002';
  expect(stripUnknownListingLinks(text, ids)).toEqual({ text, removedIds: [] });
});

test('stripUnknownListingLinks não repete ids removidos', () => {
  expect(stripUnknownListingLinks('/imovel/5 e /imovel/5', new Set()).removedIds).toEqual([5]);
});
