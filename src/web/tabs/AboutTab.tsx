const ROWS: [string, string, string][] = [
  ['Congelamento da sessão ("Não consegui processar sua mensagem" para tudo)', 'Fallback entre provedores e recuperação de sessão: a mensagem fica no histórico e a próxima funciona', 'src/server/resilience/fallback.ts, src/server/agent/agent.ts'],
  ['Erro mascarado em HTTP 200', 'Falha total responde HTTP 503 com código do erro; log estruturado por mensagem', 'src/server/http/routes/chat.ts, src/server/logging/logBuffer.ts'],
  ['Mensagem engolida em silêncio', 'Timeout por provedor (8 s), aviso visível com "Tentar de novo", limite de tamanho com mensagem clara', 'src/server/resilience/fallback.ts, src/web/tabs/ChatTab.tsx'],
  ['Dados inventados (imóvel e link que não existem)', 'Catálogo fixo no prompt e verificador que remove links de imóveis inexistentes', 'src/server/agent/prompts.ts, src/server/agent/postprocess.ts'],
  ['"---BREAK---" e markdown cru na tela', 'Pós-processamento: cada trecho vira uma bolha e o markdown é renderizado com sanitização', 'src/server/agent/postprocess.ts, src/web/components/MessageBubble.tsx'],
  ['Demo prometida adiada', 'Pedido de demo troca para o modo simulação na mesma resposta', 'src/server/agent/agent.ts, src/server/agent/prompts.ts'],
  ['Recusa de atendimento humano', 'Prompt aceita o pedido e passa contato e horários da agenda', 'src/server/agent/prompts.ts'],
  ['Promessas exageradas', 'Proibidas no prompt e verificadas na suíte de testes', 'src/server/agent/prompts.ts, src/evals/scenarios.ts'],
  ['Teste de segurança sem autorização', 'Demo local de SQL injection com a correção ao lado', 'src/server/security/sqlDemo.ts'],
];

export function AboutTab() {
  return (
    <section className="card">
      <h2 style={{ marginTop: 0, fontSize: 18 }}>Sobre este protótipo</h2>
      <p>
        Cada parte responde a um problema encontrado ao testar o agente da Nyoka Imob como cliente. A IA é real (Groq e Gemini no plano gratuito; OpenAI e Anthropic entram com chave). O catálogo, a agenda, os contatos e os dados da demo de segurança são fictícios. Nada aqui acessa o sistema de produção da Nyoka.
      </p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Achado</th><th>Como o protótipo resolve</th><th>Onde está no código</th></tr></thead>
          <tbody>
            {ROWS.map(([a, b, c]) => (
              <tr key={a}><td>{a}</td><td>{b}</td><td><code>{c}</code></td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
