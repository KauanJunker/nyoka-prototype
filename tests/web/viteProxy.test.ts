import viteConfig from '../../vite.config';

/** Mesma regra do Vite: chave com ^ é regex; senão, prefixo. */
function proxied(url: string): boolean {
  const cfg = typeof viteConfig === 'function' ? viteConfig({ mode: 'test', command: 'serve' }) : viteConfig;
  const keys = Object.keys((cfg as { server?: { proxy?: Record<string, unknown> } }).server?.proxy ?? {});
  return keys.some((k) => (k.startsWith('^') ? new RegExp(k).test(url) : url.startsWith(k)));
}

test('proxy manda as rotas da API para o servidor', () => {
  expect(proxied('/api/chat')).toBe(true);
  expect(proxied('/api/logs?sessionId=s')).toBe(true);
});

test('proxy não captura módulos do front como /api.ts', () => {
  expect(proxied('/api.ts')).toBe(false);
  expect(proxied('/api.ts?t=123')).toBe(false);
});
