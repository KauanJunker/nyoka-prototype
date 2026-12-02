import { useCallback, useState, type ReactNode } from 'react';
import { HowToModal, markHowToSeen, wasHowToSeen } from './components/HowToModal';
import { ChatTab } from './tabs/ChatTab';

type TabId = 'chat' | 'log' | 'testes' | 'seguranca' | 'sobre';
const TABS: { id: TabId; label: string }[] = [
  { id: 'chat', label: 'Chat' },
  { id: 'log', label: 'Log' },
  { id: 'testes', label: 'Testes' },
  { id: 'seguranca', label: 'Segurança' },
  { id: 'sobre', label: 'Sobre' },
];

function initialTab(): TabId {
  const hash = typeof window !== 'undefined' ? window.location.hash.slice(1) : '';
  return (TABS.find((t) => t.id === hash)?.id ?? 'chat') as TabId;
}

export function App({ panels = {} }: { panels?: Partial<Record<TabId, ReactNode>> }) {
  const [tab, setTab] = useState<TabId>(initialTab);
  const [showHowTo, setShowHowTo] = useState(() => !wasHowToSeen());
  const closeHowTo = useCallback(() => {
    markHowToSeen();
    setShowHowTo(false);
  }, []);
  const select = (id: TabId) => {
    setTab(id);
    try {
      window.history.replaceState(null, '', `#${id}`);
    } catch {
      /* ignora */
    }
  };
  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <strong>Nyoka Agents</strong>
          <span className="muted small">protótipo de confiabilidade</span>
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'tab active' : 'tab'} onClick={() => select(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <button type="button" className="ghost" onClick={() => setShowHowTo(true)}>Como testar</button>
      </header>
      <main className="main">
        {/* O chat fica montado para não perder o estado ao trocar de aba. */}
        <div hidden={tab !== 'chat'}><ChatTab /></div>
        {tab !== 'chat' && (panels[tab] ?? <p className="muted">Em breve.</p>)}
      </main>
      {showHowTo && <HowToModal onClose={closeHowTo} />}
    </div>
  );
}
