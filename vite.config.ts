import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // O proxy usa a mesma porta do servidor (PORT no .env ou no ambiente; padrão 3000).
  const apiPort = process.env.PORT ?? loadEnv(mode, process.cwd(), '').PORT ?? '3000';
  return {
    root: 'src/web',
    plugins: [react()],
    build: { outDir: '../../dist/web', emptyOutDir: true },
    // '/api/' com a barra: sem ela, o proxy também capturaria o módulo /api.ts do front.
    server: { port: 5173, proxy: { '/api/': `http://localhost:${apiPort}` } },
  };
});
