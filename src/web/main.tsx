import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AboutTab } from './tabs/AboutTab';
import { LogTab } from './tabs/LogTab';
import { SecurityTab } from './tabs/SecurityTab';
import { TestsTab } from './tabs/TestsTab';
import { getSessionId } from './session';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App
      panels={{
        log: <LogTabForCurrentSession />,
        testes: <TestsTab />,
        seguranca: <SecurityTab />,
        sobre: <AboutTab />,
      }}
    />
  </StrictMode>,
);

function LogTabForCurrentSession() {
  return <LogTab sessionId={getSessionId()} />;
}
