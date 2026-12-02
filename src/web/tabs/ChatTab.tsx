import { useEffect, useRef, useState, type FormEvent } from 'react';
import { sendMessage, type AgentMode, type AgentReply, type ChatMessage } from '../api';
import { MessageBubble } from '../components/MessageBubble';
import { ProviderPanel } from '../components/ProviderPanel';
import { clearHistory, getSessionId, loadHistory, saveHistory } from '../session';

const MAX_CHARS = 1000;

type Item =
  | { kind: 'user'; text: string }
  | { kind: 'agent'; parts: string[]; reply?: AgentReply }
  | { kind: 'error'; error: string; requestId?: string; retryText?: string };

function splitBreaks(text: string) {
  return text.split(/\s*-{3}\s*break\s*-{3}\s*/gi).map((s) => s.trim()).filter(Boolean);
}

function itemsFromHistory(history: ChatMessage[]): Item[] {
  return history.map((m) => (m.role === 'user' ? { kind: 'user', text: m.content } : { kind: 'agent', parts: splitBreaks(m.content) }));
}

function metaLine(r: AgentReply): string {
  const parts = [`via ${r.provider}`, `${r.attempts.length} tentativa${r.attempts.length > 1 ? 's' : ''}`, `${(r.latencyMs / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`];
  const failed = r.attempts.filter((a) => !a.ok).map((a) => a.provider);
  if (failed.length) parts.push(`falhou: ${[...new Set(failed)].join(', ')}`);
  if (r.hallucinationsBlocked.length) {
    parts.push(`${r.hallucinationsBlocked.length} link inventado bloqueado`);
  }
  return parts.join(' · ');
}

export function ChatTab() {
  const [sessionId, setSessionId] = useState(() => getSessionId());
  const initial = useRef(loadHistory());
  const [history, setHistory] = useState<ChatMessage[]>(initial.current.history);
  const [mode, setMode] = useState<AgentMode>(initial.current.mode);
  const [items, setItems] = useState<Item[]>(() => itemsFromHistory(initial.current.history));
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => saveHistory({ history, mode }), [history, mode]);
  useEffect(() => {
    // Com chaves: no Chromium recente scrollIntoView devolve uma Promise, e o React a trataria como limpeza.
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [items, pending]);

  async function send(message: string, retry = false) {
    const clean = message.trim();
    if (!clean || pending || clean.length > MAX_CHARS) return;
    setPending(true);
    if (!retry) {
      setItems((it) => [...it, { kind: 'user', text: clean }]);
      setText('');
    } else {
      setItems((it) => it.filter((i) => i.kind !== 'error'));
    }
    const baseHistory = retry && history[history.length - 1]?.content === clean ? history : [...history, { role: 'user' as const, content: clean }];
    const r = await sendMessage({ sessionId, text: clean, retry, history: history, mode });
    setPending(false);
    setHistory(baseHistory);
    if (r.ok) {
      setMode(r.data.mode);
      setHistory([...baseHistory, { role: 'assistant', content: r.data.parts.join('\n---BREAK---\n') }]);
      setItems((it) => [...it, { kind: 'agent', parts: r.data.parts, reply: r.data }]);
    } else {
      const error = r.status === 429 && r.retryAfterSec ? `${r.error} (aguarde cerca de ${Math.ceil(r.retryAfterSec / 60)} min)` : r.error;
      const canRetry = r.status === 503 || r.status >= 500 || r.status === 0;
      setItems((it) => [...it, { kind: 'error', error, requestId: r.requestId, retryText: canRetry ? clean : undefined }]);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(text);
  }

  function reset() {
    clearHistory();
    setSessionId(getSessionId());
    setHistory([]);
    setItems([]);
    setMode('vendedor');
  }

  return (
    <div className="chat-layout">
      <section className="chat" aria-label="Conversa">
        <div className="chat-toolbar">
          <span className={`mode-badge mode-${mode}`}>{mode === 'simulacao' ? 'Modo: simulação, corretor' : 'Modo: vendedor Nyoka'}</span>
          <span className="spacer" />
          {mode === 'vendedor' ? (
            <button type="button" disabled={pending} onClick={() => void send('Quero ver a simulação agora')}>Iniciar simulação</button>
          ) : (
            <button type="button" disabled={pending} onClick={() => void send('sair da simulação')}>Encerrar simulação</button>
          )}
          <button type="button" className="ghost" disabled={pending} onClick={reset}>Nova conversa</button>
        </div>

        <div className="messages" aria-live="polite">
          {items.length === 0 && (
            <p className="muted empty">Diga "oi" para conversar com o agente comercial da Nyoka, ou clique em "Iniciar simulação" para ver o atendimento a um comprador.</p>
          )}
          {items.map((item, i) => {
            if (item.kind === 'user') return <div key={i} className="row row-user"><MessageBubble from="user" markdown={item.text} /></div>;
            if (item.kind === 'agent') {
              return (
                <div key={i} className="row row-agent">
                  {item.parts.map((p, j) => <MessageBubble key={j} from="agent" markdown={p} />)}
                  {item.reply && <div className="meta">{metaLine(item.reply)}</div>}
                </div>
              );
            }
            return (
              <div key={i} className="row row-agent">
                <div className="bubble bubble-error" role="alert">
                  <p>{item.error}</p>
                  {item.requestId && <p className="small muted">Código do erro: {item.requestId}</p>}
                  {item.retryText && <button type="button" disabled={pending} onClick={() => void send(item.retryText!, true)}>Tentar de novo</button>}
                </div>
              </div>
            );
          })}
          {pending && <div className="row row-agent"><div className="bubble bubble-agent typing">digitando…</div></div>}
          <div ref={endRef} />
        </div>

        <form className="composer" onSubmit={onSubmit}>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send(text);
              }
            }}
            placeholder="Escreva sua mensagem…"
            rows={2}
            maxLength={MAX_CHARS}
            aria-label="Mensagem"
          />
          <div className="composer-side">
            <span className={`small ${text.length > MAX_CHARS * 0.9 ? 'error' : 'muted'}`}>{text.length}/{MAX_CHARS}</span>
            <button type="submit" disabled={pending || !text.trim()}>Enviar</button>
          </div>
        </form>
      </section>
      <ProviderPanel sessionId={sessionId} />
    </div>
  );
}
