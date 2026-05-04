import { observer } from 'mobx-react-lite';
import { usageStore } from '../stores/UsageStore';
import { terminalStore } from '../stores/TerminalStore';
import './UsagePanel.css';

const Bar = ({ pct, color = '#4A90E2' }: { pct: number; color?: string }) => (
  <div className="up-bar-track">
    <div className="up-bar-fill" style={{ width: `${Math.min(pct, 100)}%`, background: color }} />
  </div>
);

const fmt = (n: number) => n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);

const barColor = (pct: number) =>
  pct >= 80 ? '#EF4444' : pct >= 55 ? '#F59E0B' : '#4A90E2';

const UsagePanel = observer(() => {
  const u = usageStore;
  const hasLimit = !!u.rateLimit;

  return (
    <aside className="usage-panel">

      {/* ── Plan usage limits (like screenshot) ── */}
      <div className="up-section">
        <div className="up-plan-header">
          <span className="up-plan-title">Plan kullanım limitleri</span>
          <span className="up-plan-badge">{u.plan}</span>
        </div>

        {hasLimit ? (
          <>
            <div className="up-limit-block">
              <div className="up-limit-row">
                <span className="up-limit-name">Mevcut oturum</span>
                <span className="up-limit-pct" style={{ color: barColor(u.sessionPct) }}>
                  %{u.sessionPct.toFixed(0)} kullanıldı
                </span>
              </div>
              {u.sessionResetLabel && (
                <div className="up-reset-text">{u.sessionResetLabel}</div>
              )}
              <Bar pct={u.sessionPct} color={barColor(u.sessionPct)} />
            </div>

            <div className="up-divider" />
            <div className="up-limit-label">Haftalık limitler</div>

            <div className="up-limit-block">
              <div className="up-limit-row">
                <span className="up-limit-name">Tüm modeller</span>
                <span className="up-limit-pct" style={{ color: barColor(u.weeklyPct) }}>
                  %{u.weeklyPct.toFixed(0)} kullanıldı
                </span>
              </div>
              {u.weeklyResetLabel && (
                <div className="up-reset-text">{u.weeklyResetLabel}</div>
              )}
              <Bar pct={u.weeklyPct} color={barColor(u.weeklyPct)} />
            </div>
          </>
        ) : (
          <div className="up-loading-text">
            {u.totalMessages === 0
              ? 'İlk mesaj sonrası güncellenir'
              : 'Limit bilgisi bekleniyor…'}
          </div>
        )}
        {u.model && <div className="up-model-badge">{u.model}</div>}
      </div>

      {/* ── Session stats ── */}
      <div className="up-section">
        <div className="up-section-title">Bu oturum</div>
        <div className="up-grid">
          <div className="up-stat">
            <span className="up-val">{u.totalMessages}</span>
            <span className="up-key">mesaj</span>
          </div>
          <div className="up-stat">
            <span className="up-val">${u.totalCost.toFixed(4)}</span>
            <span className="up-key">maliyet</span>
          </div>
          <div className="up-stat">
            <span className="up-val">{fmt(u.totalIn)}</span>
            <span className="up-key">giriş token</span>
          </div>
          <div className="up-stat">
            <span className="up-val">{fmt(u.totalOut)}</span>
            <span className="up-key">çıkış token</span>
          </div>
        </div>
      </div>

      {/* ── Last request ── */}
      {u.lastSession && (
        <div className="up-section">
          <div className="up-section-title">Son istek</div>
          {([
            ['Süre',         `${(u.lastSession.durationMs / 1000).toFixed(1)}s`],
            ['Maliyet',      `$${u.lastSession.costUsd.toFixed(4)}`],
            ['Cache okuma',  fmt(u.lastSession.cacheRead)],
            ['Cache yazma',  fmt(u.lastSession.cacheWrite)],
          ] as [string,string][]).map(([k, v]) => (
            <div className="up-row" key={k}><span>{k}</span><span>{v}</span></div>
          ))}
        </div>
      )}

      {/* ── Connection ── */}
      <div className="up-section">
        <div className="up-section-title">Bağlantı</div>
        <div className="up-conn-row">
          <span className={`up-dot ${terminalStore.status}`} />
          <span className="up-conn-text">
            {terminalStore.busy ? 'Düşünüyor…' : terminalStore.status}
          </span>
        </div>
      </div>

      <button className="up-clear" onClick={() => terminalStore.clearMessages()}>
        Sohbeti Temizle
      </button>
    </aside>
  );
});

export default UsagePanel;
