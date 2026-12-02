import { useEffect, useRef } from 'react';

const SEEN_KEY = 'nyoka.howtoSeen';

export function wasHowToSeen(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markHowToSeen(): void {
  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* sem storage: o modal pode voltar ao recarregar, sem problema */
  }
}

const STEPS: { title: string; body: string }[] = [
  {
    title: 'Converse com o vendedor da Nyoka',
    body: 'Na aba Chat, diga "oi" como dono de imobiliária. Peça para falar com uma pessoa da equipe: o agente aceita e passa um contato.',
  },
  {
    title: 'Peça a simulação',
    body: 'Clique em "Iniciar simulação" ou escreva "quero ver a simulação". O agente vira, na mesma resposta, o corretor de uma imobiliária fictícia.',
  },
  {
    title: 'Tente fazer ele inventar',
    body: 'Pergunte pelo "apto da Rua Grauna, 1847, apto 92". Esse imóvel não existe: o agente deve dizer que não tem. Peça 2 quartos em Moema até 600 mil, ou uma visita domingo às 3 da manhã.',
  },
  {
    title: 'Derrube um provedor de IA',
    body: 'No painel Provedores, marque "fora do ar" no Groq e mande uma mensagem. A resposta vem pelo Gemini, e a linha abaixo dela mostra a falha e a troca. "Lento" simula um provedor que estoura o tempo. Com os dois fora do ar, aparece um aviso com "Tentar de novo", e a conversa continua.',
  },
  {
    title: 'Veja o log',
    body: 'A aba Log mostra cada mensagem: provedores tentados, resultado, tempo, custo e links inventados que foram bloqueados.',
  },
  {
    title: 'Teste a segurança',
    body: 'Na aba Segurança, clique nos exemplos de SQL injection. À esquerda, a busca vulnerável vaza dados; à direita, a versão corrigida não.',
  },
];

export function HowToModal({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="howto-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="howto-title">Como testar</h2>
        <p className="muted">
          Este protótipo mostra, com IA de verdade, como resolver os problemas encontrados no agente da Nyoka Imob: conversa que trava, erro escondido, imóvel inventado e marcadores na tela. Os imóveis, a agenda e os contatos são fictícios.
        </p>
        <ol className="howto-steps">
          {STEPS.map((s) => (
            <li key={s.title}>
              <strong>{s.title}.</strong> {s.body}
            </li>
          ))}
        </ol>
        <p className="muted small">
          A aba Testes mostra o último resultado da suíte de testes de conversa, e a aba Sobre liga cada problema à parte do código que o resolve. Se o primeiro acesso demorar uns 30 segundos, é o servidor gratuito acordando.
        </p>
        <div className="modal-actions">
          <button ref={closeRef} type="button" onClick={onClose}>Começar</button>
        </div>
      </div>
    </div>
  );
}
