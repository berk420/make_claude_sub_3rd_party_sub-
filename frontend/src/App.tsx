import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { authStore } from './stores/AuthStore';
import { terminalStore } from './stores/TerminalStore';
import LoginScreen from './components/LoginScreen';
import UsagePanel from './components/UsagePanel';
import ChatArea from './components/ChatArea';
import './App.css';

const App = observer(() => {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (authStore.token) {
      terminalStore.connect(authStore.token);
    }
    return () => { terminalStore.disconnect(); };
  }, [authStore.token]);

  if (!authStore.isAuthenticated) return <LoginScreen />;

  return (
    <div className="app-bg">
      <header className="app-header">
        <div className="header-left">
          <button className="sidebar-toggle" onClick={() => setSidebarOpen(o => !o)} aria-label="Toggle sidebar">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            </svg>
          </button>
          <svg className="header-logo" width="28" height="28" viewBox="0 0 46 46" fill="none">
            <path d="M22.997 4C12.507 4 4 12.507 4 23s8.507 19 18.997 19C33.49 42 42 33.493 42 23S33.49 4 22.997 4zm8.577 21.808-8.07 4.663a1.04 1.04 0 0 1-1.044 0l-8.07-4.663A1.044 1.044 0 0 1 13.866 24V14.674c0-.38.204-.731.524-.921l8.07-4.663a1.04 1.04 0 0 1 1.044 0l8.07 4.663c.32.19.524.541.524.921V24c0 .38-.204.731-.524.921z" fill="#D97706"/>
          </svg>
          <span className="header-title">Claude Terminal</span>
        </div>
        <button className="header-logout" onClick={() => authStore.logout()}>Çıkış</button>
      </header>

      <div className="app-body">
        <div className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`} onClick={() => setSidebarOpen(false)} />
        <div className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
          <UsagePanel />
        </div>
        <main className="main-content">
          <ChatArea />
        </main>
      </div>
    </div>
  );
});

export default App;
