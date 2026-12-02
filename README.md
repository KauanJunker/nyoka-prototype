# Nyoka Agents: protótipo de confiabilidade

Protótipo de um agente de IA para atendimento imobiliário. Ele mostra como resolver os problemas encontrados ao testar o agente da Nyoka Imob como cliente. Tudo roda à parte, sem tocar no sistema de produção da Nyoka e sem dados reais. Catálogo, agenda, contatos e dados da demo de segurança são fictícios.

O agente funciona como na Nyoka de verdade:

- **Modo vendedor:** começa como agente comercial da Nyoka, falando com o dono da imobiliária.
- **Modo simulação:** quando o visitante pede a demonstração, vira, na mesma resposta, o corretor de uma imobiliária fictícia e atende o visitante como comprador.
- **Volta:** a frase "sair da simulação" (ou o botão "Encerrar simulação") retorna ao modo vendedor.

## O que cada parte resolve

| Achado no teste | Como o protótipo resolve | Onde está |
| --- | --- | --- |
| Conversa trava depois de um erro ("Não consegui processar sua mensagem" para tudo) | Fallback entre provedores (Groq → Gemini → OpenAI → Anthropic), 1 nova tentativa só em erro transitório, e recuperação de sessão: a mensagem fica no histórico e a próxima funciona | `src/server/resilience/fallback.ts`, `src/server/agent/agent.ts` |
| Erro devolvido com HTTP 200 | Falha total responde **HTTP 503** com código do erro; cada mensagem gera uma linha de log JSON com provedores, tempo, tokens e custo | `src/server/http/routes/chat.ts`, `src/server/logging/logBuffer.ts` |
| Mensagem engolida em silêncio | Timeout de 8 s por provedor, aviso visível com "Tentar de novo", limite de 1.000 caracteres com mensagem clara | `src/server/resilience/fallback.ts`, `src/web/tabs/ChatTab.tsx` |
| Imóvel e link inventados | Catálogo fixo no prompt; links de imóveis que não existem são removidos e registrados como "alucinação bloqueada" | `src/server/agent/prompts.ts`, `src/server/agent/postprocess.ts` |
| "---BREAK---" e markdown cru na tela | Cada trecho vira uma bolha; o markdown é renderizado com sanitização | `src/server/agent/postprocess.ts`, `src/web/components/MessageBubble.tsx` |
| Demo prometida e adiada | Pedido de demo troca para o modo simulação na mesma resposta | `src/server/agent/agent.ts` |
| Recusa de atendimento humano | O agente aceita e passa contato e horários da agenda | `src/server/agent/prompts.ts` |
| Promessas exageradas | Proibidas no prompt e verificadas na suíte de testes | `src/evals/scenarios.ts` |
| Teste de segurança sem autorização | Demo local de SQL injection, com a correção (query parametrizada) ao lado | `src/server/security/sqlDemo.ts` |

A tela tem as abas **Chat** (com o painel para derrubar ou deixar lento cada provedor), **Log**, **Testes**, **Segurança** e **Sobre**.

## Rodar local

Requisitos: Node.js 20 ou mais novo.

```bash
npm install
cp .env.example .env     # coloque GROQ_API_KEY e/ou GEMINI_API_KEY
npm run dev
```

Abra http://localhost:5173. A API sobe na porta 3000; se ela estiver ocupada, defina `PORT=3001` (ou outra) no `.env`. O Vite usa a mesma porta no proxy.

As chaves gratuitas saem de https://console.groq.com/keys e https://aistudio.google.com/apikey. Sem nenhuma chave o app sobe e o chat responde 503 com "Nenhum provedor de IA configurado.", que é o comportamento correto.

### Modelos padrão

| Provedor | Classifica a intenção | Responde |
| --- | --- | --- |
| Groq | `openai/gpt-oss-20b` | `openai/gpt-oss-120b` |
| Gemini | `gemini-flash-lite-latest` | `gemini-flash-lite-latest` |

Esses modelos "raciocinam" antes de responder, então o app envia `reasoning_effort=low` (`GROQ_REASONING_EFFORT`, `GEMINI_REASONING_EFFORT`; use `off` para não enviar). Nomes de modelo mudam com o tempo; se um provedor responder 404 "model not found", troque o nome no `.env`.

No plano gratuito do Groq, o modelo grande tem limite de 8 mil tokens por minuto, e cada mensagem usa uns 2,5 a 3 mil. Em conversas rápidas o Groq devolve 429 e o Gemini assume: é o fallback funcionando com falha real, e aparece no Log.

### Provedores pagos (opcional)

Coloque `OPENAI_API_KEY` e/ou `ANTHROPIC_API_KEY` no `.env`. A ordem de tentativa é definida por `PROVIDER_ORDER` (padrão `groq,gemini,openai,anthropic`). Os modelos são configuráveis por `<PROVEDOR>_CLASSIFIER_MODEL` (modelo barato, classifica a intenção) e `<PROVEDOR>_RESPONDER_MODEL` (modelo forte, responde). Veja `.env.example`.

## Testes

```bash
npm test          # testes unitários: sem chave e sem custo
npm run eval      # testes de conversa contra a IA real (precisa de chave)
```

`npm run eval` roda 11 cenários tirados do teste manual (pedido de demo, pedido de humano, promessas, proteção do prompt, LGPD, orçamento, imóvel inexistente da Rua Grauna, mudança de assunto, agendamento inválido, fora de escopo, corretor humano). Ele imprime uma tabela PASSOU/FALHOU e grava `reports/eval-latest.json`. Última execução, em 01/12/2026, com Groq e Gemini nos modelos acima: 11 de 11 passaram. Na tela, a aba **Testes** roda a mesma suíte: defina `ADMIN_TOKEN` no `.env` e informe esse valor na aba. São no máximo 3 execuções por hora.

## Limites

Configuráveis no `.env`: 30 mensagens por hora por visitante, 200 por dia no servidor, 1.000 caracteres por mensagem. A demo de segurança aceita 60 buscas por hora por visitante, e cada consulta é interrompida depois de 1 segundo, numa thread separada, para uma consulta maliciosa não travar o servidor.

## Docker

```bash
docker build -t nyoka-prototipo .
docker run -p 3000:3000 --env-file .env nyoka-prototipo
```

## Estrutura

```
src/server   API (Fastify): provedores, fallback, agente, sessões, log, limites, demo de segurança
src/evals    suíte de testes de conversa (cenários, juiz, relatório)
src/web      tela em React (Vite)
tests        testes unitários (Vitest)
```

Tudo fica em memória: reiniciar o servidor apaga sessões e log. Se isso acontecer no meio de uma conversa, o navegador reenvia o histórico e a conversa continua.
